const { pool } = require('../config/db');
const {
  updateStreakOnLessonCompletion,
} = require('./streakController');

/* ------------------------------------------------------------------ */
/* Helpers                                                             */
/* ------------------------------------------------------------------ */

const PROGRESS_SELECT = `
  SELECT p.id,
         p.user_id                AS "userId",
         p.course_id              AS "courseId",
         c.course_title           AS "courseTitle",
         c.course_description     AS "courseDescription",
         c.category               AS "category",
         c.difficulty             AS "difficulty",
         c.instructor             AS "instructor",
         c.duration               AS "duration",
         c.students               AS "students",
         c.rating                 AS "rating",
         p.completed_lessons      AS "completedLessons",
         p.created_at             AS "createdAt",
         p.updated_at             AS "updatedAt"
    FROM progress p
    JOIN courses c ON c.course_id = p.course_id`;

function toProgressObject(row) {
  return {
    id: row.id,
    userId: row.userId,
    course: {
      courseId: row.courseId,
      courseTitle: row.courseTitle,
      courseDescription: row.courseDescription,
      category: row.category,
      difficulty: row.difficulty,
      instructor: row.instructor,
      duration: row.duration,
      students: row.students,
      rating: Number(row.rating),
    },
    courseId: row.courseId,
    completedLessons: row.completedLessons || [],
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

async function getCourseProgressRow(userId, courseId) {
  const res = await pool.query(
    `${PROGRESS_SELECT}
      WHERE p.user_id = $1 AND p.course_id = $2`,
    [userId, courseId]
  );
  return res.rows[0] || null;
}

/** Accepts values from JSON bodies or x-www-form-urlencoded bodies */
function pick(body, ...keys) {
  for (const k of keys) {
    if (body && body[k] !== undefined && body[k] !== null && body[k] !== '') {
      return body[k];
    }
  }
  return undefined;
}

/* ------------------------------------------------------------------ */
/* Read endpoints                                                      */
/* ------------------------------------------------------------------ */

/** GET /api/progress/user/:userId/course/:courseId */
async function getUserCourseProgress(req, res, next) {
  try {
    const { userId, courseId } = req.params;
    const row = await getCourseProgressRow(userId, courseId);

    if (!row) {
      // Return a zero-progress shell instead of 404 so the UI stays simple
      const courseRes = await pool.query(
        `SELECT course_id AS "courseId", course_title AS "courseTitle",
                course_description AS "courseDescription", category,
                difficulty, instructor, duration, students, rating
           FROM courses WHERE course_id = $1`,
        [courseId]
      );
      if (courseRes.rows.length === 0) {
        return res.status(404).json({ error: 'Course not found' });
      }
      return res.json({
        userId,
        course: courseRes.rows[0],
        courseId: parseInt(courseId, 10),
        completedLessons: [],
      });
    }

    res.json(toProgressObject(row));
  } catch (err) {
    next(err);
  }
}

/** GET /api/progress/user/:userId */
async function getAllUserProgress(req, res, next) {
  try {
    const result = await pool.query(
      `${PROGRESS_SELECT}
        WHERE p.user_id = $1
        ORDER BY p.course_id ASC`,
      [req.params.userId]
    );
    res.json(result.rows.map(toProgressObject));
  } catch (err) {
    next(err);
  }
}

/** GET /api/progress/user/:userId/summary */
async function getUserSummary(req, res, next) {
  try {
    const userId = req.params.userId;

    const stats = await pool.query(
      `WITH enrolled AS (
           SELECT p.course_id, p.completed_lessons
             FROM progress p
            WHERE p.user_id = $1
       )
       SELECT
         (SELECT COUNT(*)::int FROM enrolled)
              AS "totalCourses",
         (SELECT COUNT(*)::int FROM enrolled e
            JOIN lessons l ON l.course_id = e.course_id
           GROUP BY e.course_id
          HAVING COUNT(DISTINCT l.lesson_id) > 0
             AND CARDINALITY(e.completed_lessons) >= COUNT(DISTINCT l.lesson_id))
              AS "completed_courses_raw",
         (SELECT COALESCE(SUM(cnt), 0)::int FROM (
             SELECT COUNT(l.lesson_id) AS cnt
               FROM enrolled e
               JOIN lessons l ON l.course_id = e.course_id
           GROUP BY e.course_id) t)
              AS "totalLessons",
         (SELECT COUNT(*)::int FROM lesson_progress lp
           WHERE lp.user_id = $1 AND lp.completed = TRUE)
              AS "completedLessons",
         (SELECT COALESCE(SUM(lp.watch_time_seconds), 0)::bigint
            FROM lesson_progress lp
           WHERE lp.user_id = $1)
              AS "totalWatchTimeSeconds"`,
      [userId]
    );

    const s = stats.rows[0];

    let completedCourses = 0;
    if (s.completed_courses_raw !== null) {
      completedCourses = s.completed_courses_raw;
    }

    const totalLessons = s.totalLessons || 0;
    const completedLessons = s.completedLessons || 0;

    res.json({
      userId,
      totalCourses: s.totalCourses || 0,
      completedCourses,
      totalLessons,
      completedLessons,
      overallProgress:
        totalLessons > 0
          ? Math.round((completedLessons / totalLessons) * 100)
          : 0,
      totalWatchTimeSeconds: parseInt(s.totalWatchTimeSeconds, 10) || 0,
    });
  } catch (err) {
    next(err);
  }
}

/* ------------------------------------------------------------------ */
/* Mutation endpoints                                                  */
/* ------------------------------------------------------------------ */

/** POST /api/progress/update  { userId, courseId, lessonId } */
async function updateProgress(req, res, next) {
  try {
    const userId = pick(req.body, 'userId', 'user_id');
    const courseId = parseInt(pick(req.body, 'courseId', 'course_id'), 10);
    const lessonId = parseInt(pick(req.body, 'lessonId', 'lesson_id'), 10);

    if (!userId || !courseId || !lessonId) {
      return res.status(400).json({
        error: 'userId, courseId and lessonId are required',
      });
    }

    const before = await getCourseProgressRow(userId, courseId);
    const alreadyDone =
      before && before.completedLessons.includes(lessonId);

    // Upsert the per-course progress row and append the lesson id
    await pool.query(
      `INSERT INTO progress (user_id, course_id, completed_lessons)
       VALUES ($1, $2, ARRAY[$3]::int[])
       ON CONFLICT (user_id, course_id) DO UPDATE SET
           completed_lessons = CASE
               WHEN $3 = ANY(progress.completed_lessons)
                   THEN progress.completed_lessons
               ELSE array_append(progress.completed_lessons, $3)
           END,
           updated_at = CURRENT_TIMESTAMP`,
      [userId, courseId, lessonId]
    );

    // Mark the lesson itself complete
    await pool.query(
      `INSERT INTO lesson_progress
           (user_id, lesson_id, completed, last_watched_at)
       VALUES ($1, $2, TRUE, CURRENT_TIMESTAMP)
       ON CONFLICT (user_id, lesson_id) DO UPDATE SET
           completed       = TRUE,
           last_watched_at = CURRENT_TIMESTAMP,
           updated_at      = CURRENT_TIMESTAMP`,
      [userId, lessonId]
    );

    // Only advance the streak when the lesson was not already complete
    if (!alreadyDone) {
      await updateStreakOnLessonCompletion(userId);
    }

    const row = await getCourseProgressRow(userId, courseId);
    res.json(toProgressObject(row));
  } catch (err) {
    next(err);
  }
}

/** POST /api/progress/undo  { userId, courseId, lessonId } */
async function undoProgress(req, res, next) {
  try {
    const userId = pick(req.body, 'userId', 'user_id');
    const courseId = parseInt(pick(req.body, 'courseId', 'course_id'), 10);
    const lessonId = parseInt(pick(req.body, 'lessonId', 'lesson_id'), 10);

    if (!userId || !courseId || !lessonId) {
      return res.status(400).json({
        error: 'userId, courseId and lessonId are required',
      });
    }

    await pool.query(
      `UPDATE progress SET
           completed_lessons = array_remove(completed_lessons, $3),
           updated_at        = CURRENT_TIMESTAMP
       WHERE user_id = $1 AND course_id = $2`,
      [userId, courseId, lessonId]
    );

    await pool.query(
      `UPDATE lesson_progress SET
           completed  = FALSE,
           updated_at = CURRENT_TIMESTAMP
       WHERE user_id = $1 AND lesson_id = $2`,
      [userId, lessonId]
    );

    await pool.query(
      `UPDATE user_streaks SET
           total_lessons_completed = GREATEST(total_lessons_completed - 1, 0),
           updated_at              = CURRENT_TIMESTAMP
       WHERE user_id = $1`,
      [userId]
    );

    const row = await getCourseProgressRow(userId, courseId);
    if (!row) {
      return res.json({ userId, courseId, completedLessons: [] });
    }
    res.json(toProgressObject(row));
  } catch (err) {
    next(err);
  }
}

/* ------------------------------------------------------------------ */
/* Video playback tracking                                             */
/* ------------------------------------------------------------------ */

/** POST /api/progress/play  { userId, lessonId } */
async function recordPlay(req, res, next) {
  try {
    const userId = pick(req.body, 'userId');
    const lessonId = parseInt(pick(req.body, 'lessonId'), 10);
    if (!userId || !lessonId) {
      return res.status(400).json({ error: 'userId and lessonId are required' });
    }

    await pool.query(
      `INSERT INTO lesson_progress
           (user_id, lesson_id, play_count, last_watched_at)
       VALUES ($1, $2, 1, CURRENT_TIMESTAMP)
       ON CONFLICT (user_id, lesson_id) DO UPDATE SET
           play_count      = lesson_progress.play_count + 1,
           last_watched_at = CURRENT_TIMESTAMP,
           updated_at      = CURRENT_TIMESTAMP`,
      [userId, lessonId]
    );

    res.json({ success: true, event: 'play', lessonId });
  } catch (err) {
    next(err);
  }
}

/** POST /api/progress/pause  { userId, lessonId, currentPosition } */
async function recordPause(req, res, next) {
  try {
    const userId = pick(req.body, 'userId');
    const lessonId = parseInt(pick(req.body, 'lessonId'), 10);
    const currentPosition = String(
      pick(req.body, 'currentPosition', 'position') ?? ''
    );
    if (!userId || !lessonId) {
      return res.status(400).json({ error: 'userId and lessonId are required' });
    }

    await pool.query(
      `INSERT INTO lesson_progress
           (user_id, lesson_id, pause_count, last_position, last_watched_at)
       VALUES ($1, $2, 1, $3, CURRENT_TIMESTAMP)
       ON CONFLICT (user_id, lesson_id) DO UPDATE SET
           pause_count     = lesson_progress.pause_count + 1,
           last_position   = $3,
           last_watched_at = CURRENT_TIMESTAMP,
           updated_at      = CURRENT_TIMESTAMP`,
      [userId, lessonId, currentPosition.slice(0, 20)]
    );

    res.json({ success: true, event: 'pause', lessonId });
  } catch (err) {
    next(err);
  }
}

/** POST /api/progress/complete  { userId, lessonId } */
async function recordComplete(req, res, next) {
  try {
    const userId = pick(req.body, 'userId');
    const lessonId = parseInt(pick(req.body, 'lessonId'), 10);
    if (!userId || !lessonId) {
      return res.status(400).json({ error: 'userId and lessonId are required' });
    }

    // Resolve owning course for the lesson
    const lessonRes = await pool.query(
      'SELECT course_id FROM lessons WHERE lesson_id = $1',
      [lessonId]
    );
    if (lessonRes.rows.length === 0) {
      return res.status(404).json({ error: 'Lesson not found' });
    }
    const courseId = lessonRes.rows[0].course_id;

    const before = await getCourseProgressRow(userId, courseId);
    const alreadyDone =
      before && before.completedLessons.includes(lessonId);

    await pool.query(
      `INSERT INTO lesson_progress
           (user_id, lesson_id, completed, last_watched_at)
       VALUES ($1, $2, TRUE, CURRENT_TIMESTAMP)
       ON CONFLICT (user_id, lesson_id) DO UPDATE SET
           completed       = TRUE,
           last_watched_at = CURRENT_TIMESTAMP,
           updated_at      = CURRENT_TIMESTAMP`,
      [userId, lessonId]
    );

    await pool.query(
      `INSERT INTO progress (user_id, course_id, completed_lessons)
       VALUES ($1, $2, ARRAY[$3]::int[])
       ON CONFLICT (user_id, course_id) DO UPDATE SET
           completed_lessons = CASE
               WHEN $3 = ANY(progress.completed_lessons)
                   THEN progress.completed_lessons
               ELSE array_append(progress.completed_lessons, $3)
           END,
           updated_at = CURRENT_TIMESTAMP`,
      [userId, courseId, lessonId]
    );

    if (!alreadyDone) {
      await updateStreakOnLessonCompletion(userId);
    }

    const row = await getCourseProgressRow(userId, courseId);
    res.json({
      success: true,
      event: 'complete',
      progress: row ? toProgressObject(row) : null,
    });
  } catch (err) {
    next(err);
  }
}

/** POST /api/progress/watch-time  { userId, lessonId, watchTimeSeconds } */
async function updateWatchTime(req, res, next) {
  try {
    const userId = pick(req.body, 'userId');
    const lessonId = parseInt(pick(req.body, 'lessonId'), 10);
    const seconds = parseInt(pick(req.body, 'watchTimeSeconds'), 10);
    if (!userId || !lessonId || Number.isNaN(seconds)) {
      return res.status(400).json({
        error: 'userId, lessonId and watchTimeSeconds are required',
      });
    }

    await pool.query(
      `INSERT INTO lesson_progress
           (user_id, lesson_id, watch_time_seconds, last_watched_at)
       VALUES ($1, $2, $3, CURRENT_TIMESTAMP)
       ON CONFLICT (user_id, lesson_id) DO UPDATE SET
           watch_time_seconds = GREATEST(
               lesson_progress.watch_time_seconds, $3),
           last_watched_at = CURRENT_TIMESTAMP,
           updated_at      = CURRENT_TIMESTAMP`,
      [userId, lessonId, seconds]
    );

    res.json({ success: true, watchTimeSeconds: seconds });
  } catch (err) {
    next(err);
  }
}

/**
 * POST /api/progress/video-progress/save
 * Body: { userId, lessonId, currentTime, duration }
 * Used by CourseDetailPage to persist resume positions.
 */
async function saveVideoProgress(req, res, next) {
  try {
    const userId = pick(req.body, 'userId');
    const lessonId = parseInt(pick(req.body, 'lessonId'), 10);
    const currentTime = parseFloat(pick(req.body, 'currentTime')) || 0;
    const durationRaw = pick(req.body, 'duration');

    if (!userId || !lessonId) {
      return res.status(400).json({ error: 'userId and lessonId are required' });
    }

    await pool.query(
      `INSERT INTO video_progress (user_id, lesson_id, watch_time, duration)
       VALUES ($1, $2, $3, $4)
       ON CONFLICT (user_id, lesson_id) DO UPDATE SET
           watch_time   = EXCLUDED.watch_time,
           duration     = EXCLUDED.duration,
           last_updated = CURRENT_TIMESTAMP`,
      [
        userId,
        lessonId,
        currentTime,
        durationRaw === null || durationRaw === undefined || durationRaw === ''
          ? null
          : parseFloat(durationRaw),
      ]
    );

    res.json({ success: true, savedAt: new Date().toISOString() });
  } catch (err) {
    next(err);
  }
}

/**
 * GET /api/progress/video-progress/get/:userId/:lessonId
 * Returns { currentTime, duration } for video resume.
 */
async function getVideoProgress(req, res, next) {
  try {
    const { userId, lessonId } = req.params;
    const result = await pool.query(
      `SELECT watch_time   AS "currentTime",
              duration,
              last_updated AS "lastUpdated"
         FROM video_progress
        WHERE user_id = $1 AND lesson_id = $2`,
      [userId, lessonId]
    );

    if (result.rows.length === 0) {
      return res.json({ currentTime: 0, duration: null, lastUpdated: null });
    }

    const row = result.rows[0];
    res.json({
      currentTime: Number(row.currentTime),
      duration: row.duration !== null ? Number(row.duration) : null,
      lastUpdated: row.lastUpdated,
    });
  } catch (err) {
    next(err);
  }
}

module.exports = {
  getUserCourseProgress,
  getAllUserProgress,
  getUserSummary,
  updateProgress,
  undoProgress,
  recordPlay,
  recordPause,
  recordComplete,
  updateWatchTime,
  saveVideoProgress,
  getVideoProgress,
};
