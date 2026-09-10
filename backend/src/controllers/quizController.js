const { pool } = require('../config/db');
const { cache } = require('../config/redis');
const {
  updateStreakOnLessonCompletion,
} = require('./streakController');

const PASSING_PERCENTAGE = 60;

/**
 * Quiz rows are stored with JSONB options; map to camelCase and strip the
 * correct answer - grading happens server-side only.
 */
function mapQuiz(row) {
  let options = row.options;
  if (typeof options === 'string') {
    try {
      options = JSON.parse(options);
    } catch {
      options = [];
    }
  }
  return {
    id: row.id,
    lessonId: row.lessonId,
    question: row.question,
    options: Array.isArray(options) ? options : [],
  };
}

/**
 * Learners that never signed in through OAuth still submit quizzes
 * (e.g. the demo "temp-user"). Create a lightweight guest profile so the
 * quiz_attempts foreign key and streak engine keep working.
 */
async function ensureUserExists(userId) {
  await pool.query(
    `INSERT INTO users (user_id, name, email, provider)
     VALUES ($1, $2, $3, 'guest')
     ON CONFLICT (user_id) DO NOTHING`,
    [userId, 'Guest Learner', `${userId}@guest.learnforge.local`]
  );
}

/* ------------------------------------------------------------------ */
/* GET /api/quizzes/lesson/:lessonId                                   */
/* ------------------------------------------------------------------ */

async function getQuizzesForLesson(req, res, next) {
  try {
    const lessonId = parseInt(req.params.lessonId, 10);
    if (!Number.isFinite(lessonId)) {
      return res.status(400).json({ error: 'Invalid lessonId' });
    }

    const result = await pool.query(
      `SELECT id, lesson_id AS "lessonId", question, options
         FROM quizzes
        WHERE lesson_id = $1
        ORDER BY id`,
      [lessonId]
    );

    let quizzes = result.rows.map(mapQuiz);

    // If no custom quiz entries exist for this lesson, generate smart defaults so EVERY lesson has a 3-question quiz
    if (quizzes.length === 0) {
      const lessonRes = await pool.query(
        `SELECT l.lesson_name AS name, c.category, c.course_title AS title
           FROM lessons l
           JOIN courses c ON c.course_id = l.course_id
          WHERE l.lesson_id = $1`,
        [lessonId]
      );
      const lesson = lessonRes.rows[0] || { name: 'Lesson Concept', category: 'Web Development', title: 'Course' };

      // Create & persist 3 default questions for this lesson
      const defaultQuestions = [
        {
          question: `What is the core objective of ${lesson.name}?`,
          options: [
            `Understanding the fundamentals of ${lesson.name}`,
            `Decompiling binary drivers`,
            `Managing low-level memory pointers`,
            `Bypassing browser security protocols`
          ],
          correctOption: 0,
          explanation: `${lesson.name} focuses on core concepts in ${lesson.category || 'software engineering'}.`
        },
        {
          question: `Which best practice should be followed when working with ${lesson.name}?`,
          options: [
            `Hardcoding production credentials`,
            `Writing modular, testable, and clean code`,
            `Ignoring exception tracebacks`,
            `Disabling state management`
          ],
          correctOption: 1,
          explanation: `Modular, clean code ensures scalability and maintainability.`
        },
        {
          question: `How does ${lesson.name} contribute to building robust applications?`,
          options: [
            `By increasing network packet size`,
            `By reducing component reusability`,
            `By providing structured logic and efficient state control`,
            `By forcing single-threaded execution`
          ],
          correctOption: 2,
          explanation: `Structured logic and clean state control enable reliable application design.`
        }
      ];

      for (const q of defaultQuestions) {
        const ins = await pool.query(
          `INSERT INTO quizzes (lesson_id, question, options, correct_option, explanation)
           VALUES ($1, $2, $3::jsonb, $4, $5)
           RETURNING id, lesson_id AS "lessonId", question, options`,
          [lessonId, q.question, JSON.stringify(q.options), q.correctOption, q.explanation]
        );
        quizzes.push(mapQuiz(ins.rows[0]));
      }
    }

    res.json({
      lessonId,
      count: quizzes.length,
      quizzes,
    });
  } catch (err) {
    next(err);
  }
}

/** POST /api/quizzes - Admin endpoint to create a quiz question for a lesson */
async function createQuiz(req, res, next) {
  try {
    const { lessonId, question, options, correctOption, explanation } = req.body;
    if (!lessonId || !question || !Array.isArray(options) || options.length < 2 || correctOption === undefined) {
      return res.status(400).json({ error: 'lessonId, question, options (min 2), and correctOption index are required' });
    }

    const result = await pool.query(
      `INSERT INTO quizzes (lesson_id, question, options, correct_option, explanation)
       VALUES ($1, $2, $3::jsonb, $4, $5)
       RETURNING id, lesson_id AS "lessonId", question, options, correct_option AS "correctOption", explanation`,
      [lessonId, question, JSON.stringify(options), parseInt(correctOption, 10), explanation || null]
    );

    res.status(201).json(result.rows[0]);
  } catch (err) {
    next(err);
  }
}

/* ------------------------------------------------------------------ */
/* POST /api/quizzes/submit                                            */
/* body: { userId, lessonId, answers: [{ quizId, selectedOption }] }   */
/* ------------------------------------------------------------------ */

async function submitQuiz(req, res, next) {
  const client = await pool.connect();
  try {
    const { userId, lessonId, answers } = req.body;

    if (!userId || !lessonId || !Array.isArray(answers) || answers.length === 0) {
      return res.status(400).json({
        error: 'userId, lessonId and a non-empty answers array are required',
      });
    }

    // Load answer key for the requested quizzes of this lesson
    const quizIds = answers.map((a) => parseInt(a.quizId, 10));
    const keyRes = await pool.query(
      `SELECT id, correct_option AS "correctOption", explanation
         FROM quizzes
        WHERE lesson_id = $1 AND id = ANY($2::int[])`,
      [parseInt(lessonId, 10), quizIds]
    );
    const answerKey = new Map(keyRes.rows.map((r) => [r.id, r]));

    await ensureUserExists(userId);

    const results = [];
    let score = 0;
    const attemptRows = [];

    for (const answer of answers) {
      const quizId = parseInt(answer.quizId, 10);
      const selectedOption = parseInt(answer.selectedOption, 10);
      const key = answerKey.get(quizId);

      if (!key || !Number.isFinite(selectedOption)) continue; // stale/foreign quizId

      const isCorrect = selectedOption === key.correctOption;
      if (isCorrect) score += 1;

      results.push({
        quizId,
        selectedOption,
        correctOption: key.correctOption,
        isCorrect,
        explanation: key.explanation || null,
      });
      attemptRows.push([userId, quizId, selectedOption, isCorrect]);
    }

    // Persist every graded attempt in one round-trip
    if (attemptRows.length > 0) {
      await client.query(
        `INSERT INTO quiz_attempts (user_id, quiz_id, selected_option, is_correct)
         SELECT * FROM UNNEST($1::varchar[], $2::int[], $3::int[], $4::boolean[])`,
        [
          attemptRows.map((r) => r[0]),
          attemptRows.map((r) => r[1]),
          attemptRows.map((r) => r[2]),
          attemptRows.map((r) => r[3]),
        ]
      );
    }

    const total = results.length;
    const percentage = total > 0 ? Math.round((score / total) * 100) : 0;
    const passed = percentage >= PASSING_PERCENTAGE && total > 0;

    // Passing a quiz counts as productive activity -> advance the streak
    let streak = null;
    if (passed) {
      try {
        streak = await updateStreakOnLessonCompletion(userId);
      } catch (streakErr) {
        console.error('⚠️  Streak update failed:', streakErr.message);
      }
    }

    // Quiz performance feeds the recommender's mastery model -
    // drop the cached recommendations so the next fetch is regenerated.
    await cache.del(`recommendations:${userId}`);

    res.json({
      score,
      total,
      percentage,
      passed,
      passingScore: PASSING_PERCENTAGE,
      streak,
      results,
    });
  } catch (err) {
    next(err);
  } finally {
    client.release();
  }
}

module.exports = { getQuizzesForLesson, submitQuiz, createQuiz };
