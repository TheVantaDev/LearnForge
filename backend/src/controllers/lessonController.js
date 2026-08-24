const { pool } = require('../config/db');

const LESSON_FIELDS = `
  lesson_id AS "lessonId",
  course_id AS "courseId",
  lesson_name AS "lessonName",
  video_url  AS "videoUrl",
  duration,
  created_at AS "createdAt",
  updated_at AS "updatedAt"
`;

async function attachResources(lessons) {
  if (lessons.length === 0) return lessons;
  const ids = lessons.map((l) => l.lessonId);

  const res = await pool.query(
    `SELECT id, lesson_id   AS "lessonId",
            resource_type   AS "resourceType",
            resource_url    AS "resourceUrl",
            resource_title  AS "resourceTitle",
            display_order   AS "displayOrder"
       FROM lesson_resources
      WHERE lesson_id = ANY($1::int[])
      ORDER BY display_order ASC, id ASC`,
    [ids]
  );

  const byLesson = {};
  res.rows.forEach((r) => {
    (byLesson[r.lessonId] = byLesson[r.lessonId] || []).push(r);
  });

  // Phase 2: attach current video (upload/transcode status) per lesson
  const vids = await pool.query(
    `SELECT DISTINCT ON (lesson_id)
            id, lesson_id AS "lessonId",
            s3_raw_key    AS "s3RawKey",
            s3_hls_key    AS "s3HlsKey",
            status,
            error_message AS "errorMessage",
            file_size     AS "fileSize",
            updated_at    AS "updatedAt"
       FROM videos
      WHERE lesson_id = ANY($1::int[])
      ORDER BY lesson_id, updated_at DESC, id DESC`,
    [ids]
  );

  const videoByLesson = {};
  vids.rows.forEach((v) => {
    videoByLesson[v.lessonId] = {
      ...v,
      fileSize: v.fileSize !== null ? Number(v.fileSize) : null,
    };
  });

  return lessons.map((l) => ({
    ...l,
    resources: byLesson[l.lessonId] || [],
    video: videoByLesson[l.lessonId] || null,
  }));
}

/** GET /api/courses/:courseId/lessons */
async function getLessonsByCourse(req, res, next) {
  try {
    const result = await pool.query(
      `SELECT ${LESSON_FIELDS} FROM lessons
        WHERE course_id = $1 ORDER BY lesson_id ASC`,
      [req.params.courseId]
    );

    const lessons = await attachResources(result.rows);
    res.json(lessons);
  } catch (err) {
    next(err);
  }
}

/** GET /api/courses/:courseId/lessons/:lessonId */
async function getLessonById(req, res, next) {
  try {
    const result = await pool.query(
      `SELECT ${LESSON_FIELDS} FROM lessons
        WHERE lesson_id = $1 AND course_id = $2`,
      [req.params.lessonId, req.params.courseId]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Lesson not found' });
    }

    const [lesson] = await attachResources(result.rows);
    res.json(lesson);
  } catch (err) {
    next(err);
  }
}

/** POST /api/courses/:courseId/lessons */
async function createLesson(req, res, next) {
  try {
    const { lessonName, videoUrl, duration } = req.body;
    if (!lessonName || !lessonName.trim()) {
      return res.status(400).json({ error: 'lessonName is required' });
    }

    const course = await pool.query(
      'SELECT course_id FROM courses WHERE course_id = $1',
      [req.params.courseId]
    );
    if (course.rows.length === 0) {
      return res.status(404).json({ error: 'Course not found' });
    }

    const result = await pool.query(
      `INSERT INTO lessons (course_id, lesson_name, video_url, duration)
       VALUES ($1,$2,$3,$4) RETURNING ${LESSON_FIELDS}`,
      [
        req.params.courseId,
        lessonName.trim(),
        videoUrl,
        duration,
      ]
    );

    const [lesson] = await attachResources(result.rows);
    res.status(201).json(lesson);
  } catch (err) {
    next(err);
  }
}

/** PUT /api/courses/:courseId/lessons/:lessonId */
async function updateLesson(req, res, next) {
  try {
    const existing = await pool.query(
      'SELECT * FROM lessons WHERE lesson_id = $1 AND course_id = $2',
      [req.params.lessonId, req.params.courseId]
    );
    if (existing.rows.length === 0) {
      return res.status(404).json({ error: 'Lesson not found' });
    }

    const l = existing.rows[0];
    const b = req.body;

    const result = await pool.query(
      `UPDATE lessons SET
           lesson_name = $2,
           video_url   = $3,
           duration    = $4,
           updated_at  = CURRENT_TIMESTAMP
       WHERE lesson_id = $1
       RETURNING ${LESSON_FIELDS}`,
      [
        req.params.lessonId,
        b.lessonName !== undefined ? b.lessonName : l.lesson_name,
        b.videoUrl !== undefined ? b.videoUrl : l.video_url,
        b.duration !== undefined ? b.duration : l.duration,
      ]
    );

    const [lesson] = await attachResources(result.rows);
    res.json(lesson);
  } catch (err) {
    next(err);
  }
}

/** DELETE /api/courses/:courseId/lessons/:lessonId */
async function deleteLesson(req, res, next) {
  try {
    const result = await pool.query(
      `DELETE FROM lessons
        WHERE lesson_id = $1 AND course_id = $2
        RETURNING lesson_id`,
      [req.params.lessonId, req.params.courseId]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Lesson not found' });
    }

    res.json({ success: true, message: 'Lesson deleted successfully' });
  } catch (err) {
    next(err);
  }
}

module.exports = {
  getLessonsByCourse,
  getLessonById,
  createLesson,
  updateLesson,
  deleteLesson,
};
