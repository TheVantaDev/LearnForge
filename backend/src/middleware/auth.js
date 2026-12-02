const { verifyToken } = require('../utils/jwtUtil');
const { pool } = require('../config/db');

/** Extracts the JWT from the Authorization header or the lf_token cookie */
function extractToken(req) {
  const header = req.headers.authorization;
  if (header && header.startsWith('Bearer ')) {
    return header.slice(7);
  }
  if (req.cookies && req.cookies.lf_token) {
    return req.cookies.lf_token;
  }
  if (req.session && req.session.token) {
    return req.session.token;
  }
  return null;
}

/**
 * Hard authentication middleware.
 * Attaches req.user = { userId, email, isAdmin } or responds 401.
 */
async function requireAuth(req, res, next) {
  try {
    const token = extractToken(req);
    if (!token) {
      return res
        .status(401)
        .json({ error: 'Authentication required. Please log in.' });
    }

    const payload = verifyToken(token);
    if (!payload || !payload.userId) {
      return res.status(401).json({ error: 'Invalid or expired token' });
    }

    const result = await pool.query(
      `SELECT user_id AS "userId", name, email,
              is_admin AS "isAdmin", avatar_url AS "avatarUrl"
         FROM users WHERE user_id = $1`,
      [payload.userId]
    );

    if (result.rows.length === 0) {
      return res.status(401).json({ error: 'User no longer exists' });
    }

    req.user = {
      userId: result.rows[0].userId,
      email: result.rows[0].email,
      isAdmin: !!result.rows[0].isAdmin,
      name: result.rows[0].name,
    };
    next();
  } catch (err) {
    next(err);
  }
}

/**
 * Optional authentication: attaches req.user when a valid token exists,
 * but never blocks the request.
 */
async function optionalAuth(req, _res, next) {
  try {
    const token = extractToken(req);
    if (token) {
      const payload = verifyToken(token);
      if (payload && payload.userId) {
        const result = await pool.query(
          `SELECT user_id AS "userId", email, is_admin AS "isAdmin"
             FROM users WHERE user_id = $1`,
          [payload.userId]
        );
        if (result.rows.length > 0) {
          req.user = {
            userId: result.rows[0].userId,
            email: result.rows[0].email,
            isAdmin: !!result.rows[0].isAdmin,
          };
        }
      }
    }
    next();
  } catch {
    next();
  }
}

/** Admin-only gate. Must run after requireAuth. */
function requireAdmin(req, res, next) {
  if (!req.user) {
    return res.status(401).json({ error: 'Authentication required' });
  }
  if (!req.user.isAdmin) {
    return res
      .status(403)
      .json({ error: 'Forbidden - admin privileges required' });
  }
  next();
}

module.exports = { requireAuth, optionalAuth, requireAdmin };
