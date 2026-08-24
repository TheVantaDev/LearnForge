const { pool } = require('../config/db');
const { cache } = require('../config/redis');

const COURSES_CACHE_KEY = 'courses:all';
const COURSES_CACHE_TTL = parseInt(process.env.COURSES_CACHE_TTL, 10) || 300;

const COURSE_FIELDS = `
  course_id          AS "courseId",
  course_title       AS "courseTitle",
  course_description AS "courseDescription",
  category,
  difficulty,
  instructor,
  duration,
  students,
  rating
`;

async function invalidateCoursesCache() {
  await cache.del(COURSES_CACHE_KEY);
}

/** GET /api/courses - Redis cached (TTL 300s) */
async function getAllCourses(_req, res, next) {
  try {
    const cached = await cache.get(COURSES_CACHE_KEY);
    if (cached) {
      const payload = Array.isArray(cached) ? cached : (cached.courses || [cached]);
      return res.json(payload);
    }

    const result = await pool.query(
      `SELECT ${COURSE_FIELDS} FROM courses ORDER BY course_id ASC`
    );
    const payload = result.rows;

    await cache.set(COURSES_CACHE_KEY, payload, COURSES_CACHE_TTL);
    res.json(payload);
  } catch (err) {
    next(err);
  }
}

/** GET /api/courses/search?keyword=... */
async function searchCourses(req, res, next) {
  try {
    const keyword = (req.query.keyword || '').trim();
    if (!keyword) {
      return res.json([]);
    }

    const pattern = `%${keyword}%`;
    const result = await pool.query(
      `SELECT ${COURSE_FIELDS} FROM courses
        WHERE course_title ILIKE $1 OR course_description ILIKE $1
           OR category ILIKE $1 OR instructor ILIKE $1
        ORDER BY rating DESC NULLS LAST, course_id ASC`,
      [pattern]
    );
    res.json(result.rows);
  } catch (err) {
    next(err);
  }
}

/** GET /api/courses/:id */
async function getCourseById(req, res, next) {
  try {
    const result = await pool.query(
      `SELECT ${COURSE_FIELDS} FROM courses WHERE course_id = $1`,
      [req.params.id]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Course not found' });
    }

    res.json(result.rows[0]);
  } catch (err) {
    next(err);
  }
}

/** POST /api/courses (Admin) */
async function createCourse(req, res, next) {
  try {
    const {
      courseTitle,
      courseDescription,
      category,
      difficulty,
      instructor,
      duration,
      students = 0,
      rating = 0.0,
    } = req.body;

    if (!courseTitle || !courseTitle.trim()) {
      return res.status(400).json({ error: 'courseTitle is required' });
    }

    const result = await pool.query(
      `INSERT INTO courses
           (course_title, course_description, category, difficulty,
            instructor, duration, students, rating)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
       RETURNING ${COURSE_FIELDS}`,
      [
        courseTitle.trim(),
        courseDescription,
        category,
        difficulty || 'Beginner',
        instructor,
        duration,
        parseInt(students, 10) || 0,
        Number(rating) || 0.0,
      ]
    );

    await invalidateCoursesCache();
    res.status(201).json(result.rows[0]);
  } catch (err) {
    next(err);
  }
}

/** PUT /api/courses/:id (Admin) */
async function updateCourse(req, res, next) {
  try {
    const existing = await pool.query(
      'SELECT * FROM courses WHERE course_id = $1',
      [req.params.id]
    );
    if (existing.rows.length === 0) {
      return res.status(404).json({ error: 'Course not found' });
    }

    const c = existing.rows[0];
    const b = req.body;

    const result = await pool.query(
      `UPDATE courses SET
           course_title       = $2,
           course_description = $3,
           category           = $4,
           difficulty         = $5,
           instructor         = $6,
           duration           = $7,
           students           = $8,
           rating             = $9,
           updated_at         = CURRENT_TIMESTAMP
       WHERE course_id = $1
       RETURNING ${COURSE_FIELDS}`,
      [
        req.params.id,
        b.courseTitle !== undefined ? b.courseTitle : c.course_title,
        b.courseDescription !== undefined ? b.courseDescription : c.course_description,
        b.category !== undefined ? b.category : c.category,
        b.difficulty !== undefined ? b.difficulty : c.difficulty,
        b.instructor !== undefined ? b.instructor : c.instructor,
        b.duration !== undefined ? b.duration : c.duration,
        b.students !== undefined ? parseInt(b.students, 10) || 0 : c.students,
        b.rating !== undefined ? Number(b.rating) : c.rating,
      ]
    );

    await invalidateCoursesCache();
    res.json(result.rows[0]);
  } catch (err) {
    next(err);
  }
}

/** DELETE /api/courses/:id (Admin) */
async function deleteCourse(req, res, next) {
  try {
    const result = await pool.query(
      `DELETE FROM courses WHERE course_id = $1 RETURNING course_id`,
      [req.params.id]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Course not found' });
    }

    await invalidateCoursesCache();
    res.json({ success: true, message: 'Course deleted successfully' });
  } catch (err) {
    next(err);
  }
}

module.exports = {
  getAllCourses,
  getCourseById,
  createCourse,
  updateCourse,
  deleteCourse,
  searchCourses,
};
