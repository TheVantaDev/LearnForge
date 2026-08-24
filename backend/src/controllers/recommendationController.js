const axios = require('axios');

const { pool } = require('../config/db');
const { cache } = require('../config/redis');

// Docker network name first, host-published port as automatic fallback
const PRIMARY_RECO_URL =
  process.env.RECOMMENDATION_SERVICE_URL || 'http://recommendation:8000';
const FALLBACK_RECO_URL =
  process.env.RECOMMENDATION_SERVICE_FALLBACK_URL || 'http://localhost:8000';

const CACHE_TTL_SECONDS = 180; // 3 minutes

async function callRecommendService(userId) {
  try {
    const res = await axios.get(
      `${PRIMARY_RECO_URL}/recommend`,
      { params: { userId }, timeout: 6000 }
    );
    return res.data;
  } catch (primaryErr) {
    console.warn(
      `⚠️  Recommendation service unreachable at ${PRIMARY_RECO_URL} (${primaryErr.message}) - trying fallback`
    );
    const res = await axios.get(`${FALLBACK_RECO_URL}/recommend`, {
      params: { userId },
      timeout: 6000,
    });
    return res.data;
  }
}

/** Attach complete course rows from PostgreSQL to each recommendation */
async function enrichWithCourses(recommendations) {
  if (!Array.isArray(recommendations) || recommendations.length === 0) {
    return [];
  }

  const ids = recommendations.map((r) => parseInt(r.courseId, 10)).filter(Number.isFinite);
  if (ids.length === 0) return recommendations;

  const { rows } = await pool.query(
    `SELECT course_id   AS "courseId",
            course_title AS title,
            course_description AS description,
            category, difficulty, instructor,
            duration, students,
            rating
       FROM courses
      WHERE course_id = ANY($1::int[])`,
    [ids]
  );
  const byId = new Map(rows.map((r) => [r.courseId, r]));

  return recommendations.map((rec) => {
    const course = byId.get(parseInt(rec.courseId, 10));
    return {
      courseId: rec.courseId,
      matchScore: rec.matchScore,
      reason: rec.reason,
      // Microservice metadata, overridden by authoritative DB values when present
      ...(course || rec),
    };
  });
}

/* ------------------------------------------------------------------ */
/* GET /api/recommendations/user/:userId                               */
/* ------------------------------------------------------------------ */

async function getUserRecommendations(req, res, next) {
  try {
    const userId = String(req.params.userId || '').trim();
    if (!userId) {
      return res.status(400).json({ error: 'userId is required' });
    }

    const cacheKey = `recommendations:${userId}`;

    const cached = await cache.get(cacheKey);
    if (cached && Array.isArray(cached.recommendations)) {
      return res.json({ ...cached, cached: true });
    }

    let payload;
    try {
      payload = await callRecommendService(userId);
    } catch (err) {
      console.warn('⚠️  Python recommendation microservice offline - using smart DB fallback:', err.message);
      // Smart fallback: fetch top rated courses from PostgreSQL
      const fallbackResult = await pool.query(
        `SELECT course_id AS "courseId", course_title AS title,
                course_description AS description, category, difficulty,
                students, rating
           FROM courses
          ORDER BY rating DESC NULLS LAST, students DESC
          LIMIT 4`
      );
      payload = {
        userId,
        count: fallbackResult.rows.length,
        recommendations: fallbackResult.rows.map((c, i) => ({
          courseId: c.courseId,
          matchScore: 95 - i * 4,
          reason: i === 0 ? 'Top rated course for your skill level' : 'Popular in Cloud & Development',
          ...c,
        })),
      };
    }

    const enriched = await enrichWithCourses(payload.recommendations);
    const response = {
      userId,
      count: enriched.length,
      recommendations: enriched,
    };

    await cache.set(cacheKey, response, CACHE_TTL_SECONDS);

    res.json({ ...response, cached: false });
  } catch (err) {
    next(err);
  }
}

/* ------------------------------------------------------------------ */
/* POST /api/recommendations/:userId/refresh                           */
/* Drops the Redis cache entry - used right after a quiz submission     */
/* so the carousel updates instantly with the new mastery data.         */
/* ------------------------------------------------------------------ */

async function refreshUserRecommendations(req, res, next) {
  try {
    const userId = String(req.params.userId || '').trim();
    if (!userId) {
      return res.status(400).json({ error: 'userId is required' });
    }
    await cache.del(`recommendations:${userId}`);
    res.json({ success: true, userId, message: 'Recommendations will be regenerated on next fetch' });
  } catch (err) {
    next(err);
  }
}

module.exports = { getUserRecommendations, refreshUserRecommendations };
