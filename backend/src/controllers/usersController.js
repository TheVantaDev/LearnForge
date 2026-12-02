const { pool } = require('../config/db');

/** Ensures the authenticated user may only modify their own account */
function assertSelfOrAdmin(req, res, targetUserId) {
  if (!req.user) {
    res.status(401).json({ error: 'Authentication required' });
    return false;
  }
  if (req.user.userId !== targetUserId && !req.user.isAdmin) {
    res
      .status(403)
      .json({ error: 'You can only modify your own account' });
    return false;
  }
  return true;
}

/** GET /api/users/:userId */
async function getUser(req, res, next) {
  try {
    const result = await pool.query(
      `SELECT user_id AS "userId", name, email,
              avatar_url AS "avatarUrl", bio, location,
              is_admin AS "isAdmin",
              created_at AS "createdAt", updated_at AS "updatedAt"
         FROM users WHERE user_id = $1`,
      [req.params.userId]
    );
    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'User not found' });
    }
    const user = result.rows[0];
    user.isAdmin = !!user.isAdmin;
    res.json(user);
  } catch (err) {
    next(err);
  }
}

/** PUT /api/users/:userId - profile update from SettingsPage */
async function updateUser(req, res, next) {
  try {
    if (!assertSelfOrAdmin(req, res, req.params.userId)) return;

    const existing = await pool.query(
      'SELECT * FROM users WHERE user_id = $1',
      [req.params.userId]
    );
    if (existing.rows.length === 0) {
      return res.status(404).json({ error: 'User not found' });
    }

    const u = existing.rows[0];
    const b = req.body || {};

    const result = await pool.query(
      `UPDATE users SET
           name       = $2,
           bio        = $3,
           location   = $4,
           updated_at = CURRENT_TIMESTAMP
       WHERE user_id = $1
       RETURNING user_id AS "userId", name, email,
                 avatar_url AS "avatarUrl", bio, location,
                 is_admin AS "isAdmin",
                 created_at AS "createdAt", updated_at AS "updatedAt"`,
      [
        req.params.userId,
        b.name !== undefined && String(b.name).trim()
          ? String(b.name).trim()
          : u.name,
        b.bio !== undefined ? b.bio : u.bio,
        b.location !== undefined ? b.location : u.location,
      ]
    );

    const user = result.rows[0];
    user.isAdmin = !!user.isAdmin;
    res.json(user);
  } catch (err) {
    next(err);
  }
}

/** POST /api/users/:userId/change-password */
async function changePassword(req, res) {
  // LearnForge authenticates exclusively via GitHub OAuth, so local
  // password management is not applicable.
  res.status(400).json({
    error:
      'Password changes are managed through your GitHub account settings',
  });
}

/** DELETE /api/users/:userId */
async function deleteUser(req, res, next) {
  try {
    if (!assertSelfOrAdmin(req, res, req.params.userId)) return;

    const result = await pool.query(
      'DELETE FROM users WHERE user_id = $1 RETURNING user_id',
      [req.params.userId]
    );
    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'User not found' });
    }
    res.json({ success: true, message: 'Account deleted successfully' });
  } catch (err) {
    next(err);
  }
}

module.exports = { getUser, updateUser, changePassword, deleteUser };
