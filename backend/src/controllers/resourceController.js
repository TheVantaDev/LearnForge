const { pool } = require('../config/db');

const RESOURCE_FIELDS = `
  id,
  lesson_id      AS "lessonId",
  resource_type  AS "resourceType",
  resource_url   AS "resourceUrl",
  resource_title AS "resourceTitle",
  display_order  AS "displayOrder",
  created_at     AS "createdAt"
`;

const MAX_LIMITS = { LEETCODE: 3, GITHUB: 1, GFG: 1 };

async function assertLessonExists(req, res) {
  const result = await pool.query(
    'SELECT lesson_id FROM lessons WHERE lesson_id = $1 AND course_id = $2',
    [req.params.lessonId, req.params.courseId]
  );
  if (result.rows.length === 0) {
    res.status(404).json({ error: 'Lesson not found' });
    return false;
  }
  return true;
}

/** GET /api/courses/:courseId/lessons/:lessonId/resources */
async function getResources(req, res, next) {
  try {
    if (!(await assertLessonExists(req, res))) return;

    const result = await pool.query(
      `SELECT ${RESOURCE_FIELDS} FROM lesson_resources
        WHERE lesson_id = $1
        ORDER BY display_order ASC, id ASC`,
      [req.params.lessonId]
    );
    res.json(result.rows);
  } catch (err) {
    next(err);
  }
}

/** POST /api/courses/:courseId/lessons/:lessonId/resources */
async function createResource(req, res, next) {
  try {
    if (!(await assertLessonExists(req, res))) return;

    const type =
      req.body.resourceType ||
      req.body.type ||
      'OTHER';
    const url = req.body.resourceUrl || req.body.url;
    const title =
      req.body.resourceTitle || req.body.title || null;
    const displayOrder =
      req.body.displayOrder !== undefined
        ? parseInt(req.body.displayOrder, 10) || 0
        : 0;

    if (!url) {
      return res.status(400).json({ error: 'resourceUrl is required' });
    }

    // Enforce per-type limits (max 3 LeetCode, max 1 GitHub/GFG per lesson)
    const limit = MAX_LIMITS[type];
    if (limit) {
      const countRes = await pool.query(
        `SELECT COUNT(*)::int AS n FROM lesson_resources
          WHERE lesson_id = $1 AND resource_type = $2`,
        [req.params.lessonId, type]
      );
      if (countRes.rows[0].n >= limit) {
        return res.status(400).json({
          error: `Maximum ${limit} ${type} resource(s) allowed per lesson`,
        });
      }
    }

    const result = await pool.query(
      `INSERT INTO lesson_resources
           (lesson_id, resource_type, resource_url, resource_title, display_order)
       VALUES ($1,$2,$3,$4,$5)
       RETURNING ${RESOURCE_FIELDS}`,
      [req.params.lessonId, type, url, title, displayOrder]
    );

    res.status(201).json(result.rows[0]);
  } catch (err) {
    next(err);
  }
}

/** DELETE /api/courses/:courseId/lessons/:lessonId/resources/:resourceId */
async function deleteResource(req, res, next) {
  try {
    if (!(await assertLessonExists(req, res))) return;

    const result = await pool.query(
      `DELETE FROM lesson_resources
        WHERE id = $1 AND lesson_id = $2
        RETURNING id`,
      [req.params.resourceId, req.params.lessonId]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Resource not found' });
    }

    res.json({ success: true, message: 'Resource deleted successfully' });
  } catch (err) {
    next(err);
  }
}

module.exports = { getResources, createResource, deleteResource };
