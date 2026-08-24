const path = require('path');
const { pipeline } = require('stream/promises');
const {
  GetObjectCommand,
  PutObjectCommand,
  HeadObjectCommand,
} = require('@aws-sdk/client-s3');
const { getSignedUrl } = require('@aws-sdk/s3-request-presigner');

const { pool } = require('../config/db');
const { s3, S3_BUCKET_NAME } = require('../config/s3');
const {
  publishToQueue,
} = require('../config/queue');

const PRESIGN_TTL_SECONDS = 15 * 60; // 15 minutes

// Browser-reachable base for direct public reads of hls/* objects.
// Inside docker-compose MinIO is published on localhost:9000.
const S3_PUBLIC_BASE =
  process.env.S3_PUBLIC_BASE ||
  `http://localhost:9000/${S3_BUCKET_NAME}`;

/* ------------------------------------------------------------------ */
/* Helpers                                                             */
/* ------------------------------------------------------------------ */

function sanitizeFilename(name) {
  return String(name || 'video')
    .replace(/[^a-zA-Z0-9._-]/g, '_')
    .slice(-120); // keep the tail so extension survives
}

function mapVideo(row) {
  if (!row) return null;
  return {
    id: row.id,
    lessonId: row.lessonId,
    courseId: row.courseId,
    s3RawKey: row.s3RawKey,
    s3HlsKey: row.s3HlsKey,
    status: row.status,
    errorMessage: row.errorMessage,
    fileSize: row.fileSize !== null ? Number(row.fileSize) : null,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

async function fetchVideoById(videoId) {
  const res = await pool.query(
    `SELECT v.id, v.lesson_id    AS "lessonId",
            l.course_id          AS "courseId",
            v.s3_raw_key         AS "s3RawKey",
            v.s3_hls_key         AS "s3HlsKey",
            v.status,
            v.error_message      AS "errorMessage",
            v.file_size          AS "fileSize",
            v.created_at         AS "createdAt",
            v.updated_at         AS "updatedAt"
       FROM videos v
       JOIN lessons l ON l.lesson_id = v.lesson_id
      WHERE v.id = $1`,
    [videoId]
  );
  return res.rows[0] || null;
}

/* ------------------------------------------------------------------ */
/* 1. POST /api/videos/upload-url                                      */
/* ------------------------------------------------------------------ */
async function requestUploadUrl(req, res, next) {
  try {
    const { filename, fileType, lessonId, courseId } = req.body;

    if (!filename || !lessonId || !courseId) {
      return res.status(400).json({
        error: 'filename, lessonId and courseId are required',
      });
    }

    // Validate the lesson actually belongs to the given course
    const lessonRes = await pool.query(
      'SELECT lesson_id FROM lessons WHERE lesson_id = $1 AND course_id = $2',
      [lessonId, courseId]
    );
    if (lessonRes.rows.length === 0) {
      return res
        .status(404)
        .json({ error: 'Lesson not found in the specified course' });
    }

    // Unique object key: raw/<courseId>/<lessonId>-<ts>-<filename>
    const s3Key = `raw/${parseInt(courseId, 10)}/${parseInt(
      lessonId,
      10
    )}-${Date.now()}-${sanitizeFilename(filename)}`;

    // Pre-signed PUT URL (valid for 15 minutes)
    const putCommand = new PutObjectCommand({
      Bucket: S3_BUCKET_NAME,
      Key: s3Key,
      ContentType: fileType || 'application/octet-stream',
    });
    const uploadUrl = await getSignedUrl(s3, putCommand, {
      expiresIn: PRESIGN_TTL_SECONDS,
    });

    // Upsert the video record - one active record per lesson:
    // re-uploading replaces the previous raw key and restarts the pipeline.
    const upsert = await pool.query(
      `INSERT INTO videos (lesson_id, s3_raw_key, status)
       VALUES ($1, $2, 'UPLOADING')
       RETURNING id`,
      [lessonId, s3Key]
    );

    // Keep a single canonical video per lesson: retire older rows
    await pool.query(
      `DELETE FROM videos WHERE lesson_id = $1 AND id <> $2`,
      [lessonId, upsert.rows[0].id]
    );

    const videoId = upsert.rows[0].id;

    res.status(201).json({ uploadUrl, s3Key, videoId });
  } catch (err) {
    next(err);
  }
}

/* ------------------------------------------------------------------ */
/* 2. POST /api/videos/upload-complete                                 */
/* ------------------------------------------------------------------ */
async function notifyUploadComplete(req, res, next) {
  try {
    const { videoId, s3Key } = req.body;
    const fileSize =
      req.body.fileSize !== undefined && req.body.fileSize !== null
        ? BigInt(req.body.fileSize)
        : null;

    if (!videoId || !s3Key) {
      return res
        .status(400)
        .json({ error: 'videoId and s3Key are required' });
    }

    const video = await fetchVideoById(videoId);
    if (!video) {
      return res.status(404).json({ error: 'Video not found' });
    }
    if (video.s3RawKey !== s3Key) {
      return res
        .status(400)
        .json({ error: 's3Key does not match the registered upload' });
    }

    // Verify the object really landed in MinIO/S3 before queueing
    try {
      await s3.send(
        new HeadObjectCommand({ Bucket: S3_BUCKET_NAME, Key: s3Key })
      );
    } catch (headErr) {
      await pool.query(
        `UPDATE videos SET
             status        = 'FAILED',
             error_message = $2,
             updated_at    = CURRENT_TIMESTAMP
         WHERE id = $1`,
        [videoId, `Object not found in storage after upload (${headErr.name})`]
      );
      return res.status(400).json({
        success: false,
        error:
          'Uploaded file was not found in storage. Re-run the upload flow.',
        videoId,
      });
    }

    // Mark QUEUED and persist file size
    await pool.query(
      `UPDATE videos SET
           status     = 'QUEUED',
           file_size  = $2,
           error_message = NULL,
           updated_at = CURRENT_TIMESTAMP
       WHERE id = $1`,
      [videoId, fileSize]
    );

    // Publish transcode job to RabbitMQ
    const message = {
      videoId: parseInt(videoId, 10),
      lessonId: video.lessonId,
      courseId: video.courseId,
      s3RawKey: video.s3RawKey,
      createdAt: new Date().toISOString(),
    };
    await publishToQueue(process.env.QUEUE_NAME, message);

    console.log('📨 Transcode job queued:', JSON.stringify(message));

    res.json({
      success: true,
      message: 'Video queued for background transcoding',
      videoId: parseInt(videoId, 10),
    });
  } catch (err) {
    next(err);
  }
}

/* ------------------------------------------------------------------ */
/* 3. GET /api/videos/:videoId/status                                  */
/* ------------------------------------------------------------------ */
async function getVideoStatus(req, res, next) {
  try {
    const video = await fetchVideoById(req.params.videoId);
    if (!video) {
      return res.status(404).json({ error: 'Video not found' });
    }

    res.json(mapVideo(video));
  } catch (err) {
    next(err);
  }
}

/**
 * GET /api/videos/stream/:videoId
 * URL resolver for the player (Phase 3).
 *
 * READY videos resolve to the public adaptive-bitrate HLS stream:
 *   { streamUrl, status: 'READY', qualities: ['360p','720p','1080p'] }
 *
 * Videos still processing fall back to a presigned raw-file preview so
 * admins can verify uploads before transcoding completes.
 */
async function getStreamUrl(req, res, next) {
  try {
    const video = await fetchVideoById(req.params.videoId);
    if (!video) {
      return res.status(404).json({ error: 'Video not found' });
    }

    // Adaptive HLS stream is live -> hand out the public master.m3u8.
    // The bucket policy allows anonymous reads of hls/* objects and MinIO's
    // CORS config covers the dev origins, so no signing is needed.
    if (video.status === 'READY' && video.s3HlsKey) {
      const streamUrl = `${S3_PUBLIC_BASE}/${video.s3HlsKey}`;
      // Same-origin fallback route served by this backend (no CORS at all)
      const proxyUrl = `/api/videos/hls/${video.courseId}/${
        video.lessonId
      }/master.m3u8`;
      return res.json({
        streamUrl,
        proxyUrl,
        status: video.status,
        qualities: ['360p', '720p', '1080p'],
        type: 'hls',
      });
    }

    // Not ready yet - expose pipeline status plus a temporary raw preview
    let previewUrl = null;
    if (video.s3RawKey) {
      try {
        previewUrl = await getSignedUrl(
          s3,
          new GetObjectCommand({
            Bucket: S3_BUCKET_NAME,
            Key: video.s3RawKey,
          }),
          { expiresIn: 3600 }
        );
      } catch {
        previewUrl = null;
      }
    }

    res.json({
      streamUrl: previewUrl,
      status: video.status,
      qualities: [],
      type: 'raw',
      errorMessage: video.errorMessage || null,
    });
  } catch (err) {
    next(err);
  }
}

/* ------------------------------------------------------------------ */
/* 4. GET /api/videos/hls/:courseId/:lessonId/:file                    */
/* ------------------------------------------------------------------ */

const HLS_MIME_TYPES = {
  '.m3u8': 'application/vnd.apple.mpegurl',
  '.ts': 'video/mp2t',
};

/**
 * Streaming proxy for HLS objects. Serves hls/<courseId>/<lessonId>/<file>
 * straight from MinIO through Express with correct MIME types - a CORS-free
 * playback path for browsers when direct MinIO access isn't available.
 */
/**
 * Streaming proxy for HLS objects. Serves hls/<courseId>/<lessonId>/<file>
 * straight from MinIO through Express with correct MIME types - a CORS-free
 * playback path for browsers when direct MinIO access isn't available.
 */
async function streamHlsFile(req, res, next) {
  try {
    const { courseId, lessonId } = req.params;
    // Prevent path traversal - only plain filenames may be requested
    const file = String(req.params.file || '').replace(/[^a-zA-Z0-9._-]/g, '');
    if (!file) {
      return res.status(400).json({ error: 'Invalid HLS file name' });
    }

    const key = `hls/${parseInt(courseId, 10)}/${parseInt(lessonId, 10)}/${file}`;
    const ext = path.extname(file).toLowerCase();
    const contentType = HLS_MIME_TYPES[ext] || 'application/octet-stream';

    const object = await s3.send(
      new GetObjectCommand({ Bucket: S3_BUCKET_NAME, Key: key })
    );

    res.setHeader('Content-Type', contentType);
    res.setHeader('Cache-Control', 'public, max-age=86400');
    if (object.ContentLength !== undefined) {
      res.setHeader('Content-Length', String(object.ContentLength));
    }
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Accept-Ranges', 'bytes');

    await pipeline(object.Body, res);
  } catch (err) {
    if (['NoSuchKey', 'NotFound', '404'].includes(err.name)) {
      return res.status(404).json({ error: 'HLS segment not found' });
    }
    next(err);
  }
}

module.exports = {
  requestUploadUrl,
  notifyUploadComplete,
  getVideoStatus,
  getStreamUrl,
  streamHlsFile,
};
