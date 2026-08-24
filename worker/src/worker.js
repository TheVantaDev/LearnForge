/**
 * worker.js - LearnForge background video transcoding worker
 *
 * Pipeline per job message { videoId, lessonId, courseId, s3RawKey }:
 *   1. videos.status -> 'PROCESSING'
 *   2. Download raw object from MinIO/S3 to /tmp/transcode/<job>/
 *   3. FFmpeg transcode into HLS ladder (360p/720p/1080p + master.m3u8)
 *   4. Recursively upload hls/${courseId}/${lessonId}/** back to MinIO/S3
 *      (.m3u8 -> application/vnd.apple.mpegurl, .ts -> video/mp2t)
 *   5. videos: status='READY', s3_hls_key='hls/.../master.m3u8'
 *   6. lessons.video_url = public master.m3u8 URL (adaptive stream live)
 *   7. Clean temp files + ack the message
 *
 * On any failure: videos.status='FAILED' with error_message, message nacked
 * without requeue so a poison job cannot spin-loop the broker.
 */

require('dotenv').config();

const fs = require('fs');
const fsp = require('fs/promises');
const path = require('path');

const amqp = require('amqplib');
const { pipeline } = require('stream/promises');
const {
  S3Client,
  GetObjectCommand,
  PutObjectCommand,
} = require('@aws-sdk/client-s3');
const { Pool } = require('pg');
const ffmpeg = require('fluent-ffmpeg');
const { transcodeToHls } = require('./transcoder');

/* ------------------------------------------------------------------ */
/* Configuration                                                       */
/* ------------------------------------------------------------------ */

const RABBITMQ_URL =
  process.env.RABBITMQ_URL || 'amqp://guest:guest@localhost:5672';
const QUEUE_NAME = process.env.QUEUE_NAME || 'video_transcode_queue';

const S3_BUCKET_NAME = process.env.S3_BUCKET_NAME || 'learnforge-videos';
// Public base used inside lessons.video_url (browser-reachable endpoint).
const S3_PUBLIC_BASE =
  process.env.S3_PUBLIC_BASE || `http://localhost:9000/${S3_BUCKET_NAME}`;

const TMP_ROOT = process.env.TRANSCODE_TMP_DIR || '/tmp/transcode';

/* ------------------------------------------------------------------ */
/* PostgreSQL                                                          */
/* ------------------------------------------------------------------ */

const pool = new Pool({
  host: process.env.DB_HOST || 'localhost',
  port: parseInt(process.env.DB_PORT || '5432', 10),
  user: process.env.DB_USER || 'postgres',
  password: process.env.DB_PASSWORD || 'postgres',
  database: process.env.DB_NAME || 'learnforge',
  max: 5,
});

async function setVideoStatus(videoId, fields) {
  // fields: { status, errorMessage?, s3HlsKey? }
  const sets = ['status = $2', 'updated_at = CURRENT_TIMESTAMP'];
  const params = [videoId, fields.status];
  if (fields.errorMessage !== undefined) {
    sets.push(`error_message = $${params.push(fields.errorMessage)}`);
  } else if (fields.status !== 'FAILED') {
    sets.push('error_message = NULL');
  }
  if (fields.s3HlsKey !== undefined) {
    sets.push(`s3_hls_key = $${params.push(fields.s3HlsKey)}`);
  }
  await pool.query(
    `UPDATE videos SET ${sets.join(', ')} WHERE id = $1`,
    params
  );
}

async function markLessonReady(lessonId, masterUrl) {
  await pool.query(
    `UPDATE lessons SET video_url = $2 WHERE lesson_id = $1`,
    [lessonId, masterUrl]
  );
}

/* ------------------------------------------------------------------ */
/* MinIO / S3                                                          */
/* ------------------------------------------------------------------ */

const s3 = new S3Client({
  endpoint: process.env.S3_ENDPOINT || 'http://localhost:9000',
  region: process.env.S3_REGION || 'us-east-1',
  credentials: {
    accessKeyId: process.env.S3_ACCESS_KEY || 'minioadmin',
    secretAccessKey: process.env.S3_SECRET_KEY || 'minioadmin',
  },
  forcePathStyle: (process.env.S3_FORCE_PATH_STYLE || 'true') === 'true',
});

/** Correct MIME types so browsers/HLS.js can consume objects straight from MinIO */
function contentTypeFor(filename) {
  const ext = path.extname(filename).toLowerCase();
  switch (ext) {
    case '.m3u8':
      return 'application/vnd.apple.mpegurl';
    case '.ts':
      return 'video/mp2t';
    case '.mp4':
      return 'video/mp4';
    default:
      return 'application/octet-stream';
  }
}

async function downloadFromS3(s3Key, destPath) {
  const res = await s3.send(
    new GetObjectCommand({ Bucket: S3_BUCKET_NAME, Key: s3Key })
  );
  await pipeline(res.Body, fs.createWriteStream(destPath));
  const stat = await fsp.stat(destPath);
  console.log(
    `⬇️  Downloaded s3://${S3_BUCKET_NAME}/${s3Key} (${(stat.size / 1024 / 1024).toFixed(2)} MB)`
  );
}

/** Recursively upload every file under `dir` to keyPrefix */
async function uploadDirectoryToS3(dir, keyPrefix) {
  let uploaded = 0;
  const entries = await fsp.readdir(dir, { withFileTypes: true });
  for (const entry of entries) {
    const abs = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      uploaded += await uploadDirectoryToS3(abs, `${keyPrefix}/${entry.name}`);
    } else {
      const key = `${keyPrefix}/${entry.name}`;
      const body = await fsp.readFile(abs);
      await s3.send(
        new PutObjectCommand({
          Bucket: S3_BUCKET_NAME,
          Key: key,
          Body: body,
          ContentType: contentTypeFor(entry.name),
        })
      );
      uploaded += 1;
      if (uploaded % 25 === 0) {
        console.log(`   ☁️  Uploaded ${uploaded} files so far...`);
      }
    }
  }
  return uploaded;
}

async function rmDirRecursive(dir) {
  try {
    await fsp.rm(dir, { recursive: true, force: true });
  } catch (err) {
    console.warn(`⚠️  Failed to clean temp dir ${dir}:`, err.message);
  }
}

/* ------------------------------------------------------------------ */
/* Job processing                                                      */
/* ------------------------------------------------------------------ */

async function processMessage(msg) {
  const job = JSON.parse(msg.content.toString('utf8'));

  // Synthetic jobs from the admin "Simulate Traffic Spike" button: burn CPU
  // for a few seconds and ack - they never touch PostgreSQL or MinIO.
  if (job.simulate === true) {
    const dwell = 8000 + Math.floor(Math.random() * 9000);
    console.log(
      `🧪 Simulation job ${job.index ?? '?'}/${job.batchSize ?? '?'} (batch ${String(
        job.batchId ?? '-'
      ).slice(0, 8)}) - simulating a ${Math.round(dwell / 1000)}s transcode...`
    );
    await new Promise((resolve) => setTimeout(resolve, dwell));
    console.log(`✅ Simulation job done (batch ${String(job.batchId ?? '-').slice(0, 8)})`);
    return { ok: true };
  }

  const { videoId, lessonId, courseId, s3RawKey } = job;
  const jobTag = `video#${videoId}`;

  console.log('\n==========================================');
  console.log(`📨 Received transcode job:`, JSON.stringify(job));

  // 1. Mark PROCESSING
  await setVideoStatus(videoId, { status: 'PROCESSING' });
  console.log(`🔄 ${jobTag}: status=PROCESSING`);

  // 2. Prepare temp workspace and download raw upload
  const jobDir = path.join(TMP_ROOT, `job-${videoId}-${Date.now()}`);
  const inputExt = path.extname(s3RawKey) || '.mp4';
  const inputPath = path.join(jobDir, `input${inputExt}`);
  const outputDir = path.join(jobDir, 'hls');
  await fsp.mkdir(outputDir, { recursive: true });

  try {
    await downloadFromS3(s3RawKey, inputPath);

    // 3. FFmpeg multi-bitrate HLS transcode
    const { masterPlaylist } = await transcodeToHls(inputPath, outputDir, {
      onProgress: (rendition, pct) => {
        console.log(`   ⏳ [${rendition}] ${Math.floor(pct)}% done`);
      },
    });

    // 4. Upload every .m3u8 / .ts file under hls/${courseId}/${lessonId}/
    const hlsPrefix = `hls/${courseId}/${lessonId}`;
    const count = await uploadDirectoryToS3(outputDir, hlsPrefix);
    console.log(`☁️  ${jobTag}: uploaded ${count} HLS files to ${hlsPrefix}/`);

    // 5. videos -> READY with the master playlist key
    const masterKey = `${hlsPrefix}/${path.basename(masterPlaylist)}`; // .../master.m3u8
    await setVideoStatus(videoId, { status: 'READY', s3HlsKey: masterKey });
    console.log(`✅ ${jobTag}: status=READY, s3_hls_key=${masterKey}`);

    // 6. lessons.video_url -> public adaptive stream URL
    const publicMasterUrl = `${S3_PUBLIC_BASE}/${masterKey}`;
    await markLessonReady(lessonId, publicMasterUrl);
    console.log(`🔗 ${jobTag}: lessons.video_url=${publicMasterUrl}`);

    // 7. Cleanup + ack handled by caller on success
    await rmDirRecursive(jobDir);
    console.log(`🧹 ${jobTag}: temp files cleaned`);
    console.log('==========================================\n');
    return { ok: true };
  } catch (err) {
    // Failure path: FAILED + error_message, keep logs tight
    const message = String(err.message || err).slice(0, 500);
    console.error(`❌ ${jobTag} transcode failed:`, message);
    try {
      await setVideoStatus(videoId, {
        status: 'FAILED',
        errorMessage: message,
      });
    } catch (dbErr) {
      console.error(`❌ ${jobTag}: could not persist FAILED state:`, dbErr.message);
    }
    await rmDirRecursive(jobDir);
    return { ok: false, error: message };
  }
}

/* ------------------------------------------------------------------ */
/* RabbitMQ consumer lifecycle                                         */
/* ------------------------------------------------------------------ */

let connection = null;
let channel = null;
let shuttingDown = false;

function scheduleReconnect() {
  if (shuttingDown) return;
  setTimeout(() => {
    if (!shuttingDown) startWorker();
  }, 3000);
}

async function startWorker() {
  try {
    console.log('🐇 Connecting to RabbitMQ...');
    connection = await amqp.connect(RABBITMQ_URL, { heartbeat: 10 });
    channel = await connection.createChannel();

    connection.on('error', (err) =>
      console.error('❌ RabbitMQ connection error:', err.code || err.message)
    );
    connection.on('close', () => {
      channel = null;
      connection = null;
      if (!shuttingDown) {
        console.warn('⚠️  RabbitMQ closed - reconnecting in 3s...');
        scheduleReconnect();
      }
    });

    // Durable queue matches the backend publisher; one job at a time keeps
    // CPU/memory sane while multiple ffmpeg passes are running.
    await channel.assertQueue(QUEUE_NAME, { durable: true });
    await channel.prefetch(1);

    console.log(`👂 Waiting for jobs on queue "${QUEUE_NAME}"`);

    channel.consume(
      QUEUE_NAME,
      async (msg) => {
        if (!msg) return;
        let result;
        try {
          result = await processMessage(msg);
        } catch (err) {
          console.error('❌ Unexpected worker crash:', err);
          result = { ok: false, error: String(err.message || err) };
        }

        if (result.ok) {
          channel.ack(msg); // job complete - remove from queue
        } else {
          // Reject safely: no requeue so a bad file can't loop forever.
          channel.nack(msg, false, false);
          console.warn('🗑️  Job rejected (not requeued):', result.error);
        }
      },
      { noAck: false }
    );

    console.log('✅ Transcoding worker ready');
  } catch (err) {
    console.error('❌ Worker startup failed:', err.code || err.message);
    console.log('🔁 Retrying in 3s...');
    scheduleReconnect();
  }
}

async function shutdown(signal) {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(`\n👋 ${signal} received - shutting down worker...`);
  try {
    if (channel) await channel.close();
    if (connection) await connection.close();
  } catch {
    /* ignore shutdown races */
  }
  try {
    await pool.end();
  } catch {
    /* ignore */
  }
  process.exit(0);
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));

(async function main() {
  console.log('🏭 LearnForge transcoding worker starting...');
  console.log(`   Queue:     ${QUEUE_NAME}`);
  console.log(`   Storage:   ${process.env.S3_ENDPOINT || 'http://localhost:9000'} (bucket: ${S3_BUCKET_NAME})`);
  console.log(`   DB:        ${process.env.DB_HOST || 'localhost'}:${process.env.DB_PORT || 5432}/${process.env.DB_NAME || 'learnforge'}`);

  // Verify dependencies early but stay resilient (compose healthchecks +
  // reconnect loop handle slow-starting services).
  try {
    await pool.query('SELECT 1');
    console.log('✅ Connected to PostgreSQL');
  } catch (err) {
    console.error('❌ PostgreSQL unreachable:', err.message);
  }

  // ffmpeg binary sanity check + version banner
  ffmpeg.getAvailableCodecs((err, codecs) => {
    if (err || !codecs.libx264) {
      console.error('❌ libx264 encoder unavailable - check the Dockerfile!');
    } else {
      console.log('✅ FFmpeg ready (libx264 + AAC available)');
    }
  });

  await startWorker();
})();
