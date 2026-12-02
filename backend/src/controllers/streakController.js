const { pool } = require('../config/db');

/** Returns today's date as YYYY-MM-DD in server-local time */
function today() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
    d.getDate()
  ).padStart(2, '0')}`;
}

function yesterday() {
  const d = new Date();
  d.setDate(d.getDate() - 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
    d.getDate()
  ).padStart(2, '0')}`;
}

function mapStreak(row) {
  if (!row) {
    return {
      userId: null,
      currentStreak: 0,
      longestStreak: 0,
      lastActiveDate: null,
      totalLessonsCompleted: 0,
    };
  }
  return {
    id: row.id,
    userId: row.userId,
    currentStreak: row.currentStreak,
    longestStreak: row.longestStreak,
    lastActiveDate: row.lastActiveDate,
    totalLessonsCompleted: row.totalLessonsCompleted,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

/**
 * Shared streak engine.
 * Called by progressController when a lesson is completed for the
 * first time. Advances the day-based streak and bumps the lesson counter.
 */
async function updateStreakOnLessonCompletion(userId) {
  const res = await pool.query(
    `SELECT * FROM user_streaks WHERE user_id = $1`,
    [userId]
  );

  const t = today();
  const y = yesterday();

  let current = 1;
  let longest = 1;

  if (res.rows.length > 0) {
    const s = res.rows[0];
    const lastActive = s.last_active_date
      ? new Date(s.last_active_date).toISOString().slice(0, 10)
      : null;

    if (lastActive === t) {
      // Already active today - streak unchanged
      current = Math.max(s.current_streak, 1);
    } else if (lastActive === y) {
      current = s.current_streak + 1;
    } else {
      current = 1; // streak was broken
    }
    longest = Math.max(current, s.longest_streak);

    await pool.query(
      `UPDATE user_streaks SET
           current_streak   = $2,
           longest_streak   = $3,
           last_active_date = $4,
           total_lessons_completed = total_lessons_completed + 1,
           updated_at       = CURRENT_TIMESTAMP
       WHERE user_id = $1`,
      [userId, current, longest, t]
    );
  } else {
    await pool.query(
      `INSERT INTO user_streaks
           (user_id, current_streak, longest_streak,
            last_active_date, total_lessons_completed)
       VALUES ($1, 1, 1, $2, 1)`,
      [userId, t]
    );
    current = 1;
    longest = 1;
  }

  return { currentStreak: current, longestStreak: longest };
}

/** GET /api/streaks/:userId */
async function getStreak(req, res, next) {
  try {
    const result = await pool.query(
      `SELECT id,
              user_id                 AS "userId",
              current_streak          AS "currentStreak",
              longest_streak          AS "longestStreak",
              last_active_date        AS "lastActiveDate",
              total_lessons_completed AS "totalLessonsCompleted",
              created_at              AS "createdAt",
              updated_at              AS "updatedAt"
         FROM user_streaks WHERE user_id = $1`,
      [req.params.userId]
    );
    res.json(mapStreak(result.rows[0]));
  } catch (err) {
    next(err);
  }
}

/** POST /api/streaks/:userId/update */
async function updateStreak(req, res, next) {
  try {
    const userId = req.params.userId;
    const explicit =
      req.body &&
      req.body.lessonCompleted !== undefined &&
      req.body.lessonCompleted === false;

    if (explicit) {
      // Caller explicitly says "do not count a lesson completion";
      // just touch last_active_date without advancing counters.
      await pool.query(
        `INSERT INTO user_streaks
             (user_id, current_streak, longest_streak, last_active_date)
         VALUES ($1, 1, 1, $2)
         ON CONFLICT (user_id) DO UPDATE SET
             last_active_date = $2,
             updated_at       = CURRENT_TIMESTAMP`,
        [userId, today()]
      );
    } else {
      await updateStreakOnLessonCompletion(userId);
    }

    const result = await pool.query(
      `SELECT id,
              user_id                 AS "userId",
              current_streak          AS "currentStreak",
              longest_streak          AS "longestStreak",
              last_active_date        AS "lastActiveDate",
              total_lessons_completed AS "totalLessonsCompleted"
         FROM user_streaks WHERE user_id = $1`,
      [userId]
    );
    res.json(mapStreak(result.rows[0]));
  } catch (err) {
    next(err);
  }
}

module.exports = { getStreak, updateStreak, updateStreakOnLessonCompletion };
