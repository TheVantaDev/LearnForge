const axios = require('axios');
const crypto = require('crypto');
const { pool } = require('../config/db');
const { signToken } = require('../utils/jwtUtil');

/**
 * POST /api/auth/github
 * Exchanges a GitHub OAuth code for an access token, fetches the profile,
 * upserts the user in PostgreSQL, then returns a JWT + user object.
 */
async function githubLogin(req, res, next) {
  try {
    const { code } = req.body;
    if (!code) {
      return res.status(400).json({ error: 'GitHub authorization code is required' });
    }

    const clientId = process.env.GITHUB_CLIENT_ID;
    const clientSecret = process.env.GITHUB_CLIENT_SECRET;
    if (!clientId || !clientSecret) {
      return res.status(500).json({ error: 'GitHub OAuth is not configured' });
    }

    // 1. Exchange code -> access token
    const tokenRes = await axios.post(
      'https://github.com/login/oauth/access_token',
      { client_id: clientId, client_secret: clientSecret, code },
      { headers: { Accept: 'application/json' }, timeout: 10000 }
    );

    const accessToken = tokenRes.data && tokenRes.data.access_token;
    if (!accessToken) {
      return res.status(401).json({
        error: (tokenRes.data && tokenRes.data.error_description) ||
          'Failed to exchange GitHub code for access token',
      });
    }

    const ghHeaders = {
      Authorization: `Bearer ${accessToken}`,
      Accept: 'application/vnd.github+json',
    };

    // 2. Fetch GitHub profile + primary email
    const profileRes = await axios.get('https://api.github.com/user', {
      headers: ghHeaders,
      timeout: 10000,
    });
    const profile = profileRes.data;

    let email = profile.email || null;
    if (!email) {
      const emailsRes = await axios.get('https://api.github.com/user/emails', {
        headers: ghHeaders,
        timeout: 10000,
      });
      const primary =
        Array.isArray(emailsRes.data) &&
        emailsRes.data.find((e) => e.primary && e.verified);
      email = primary ? primary.email : null;
    }
    if (!email) {
      email = `${profile.login}@users.noreply.github.com`;
    }

    // 3. Upsert user in PostgreSQL
    const adminEmails = (process.env.ADMIN_EMAILS || '')
      .split(',')
      .map((e) => e.trim().toLowerCase())
      .filter(Boolean);
    const shouldBeAdmin = adminEmails.includes(email.toLowerCase());

    const upsert = await pool.query(
      `INSERT INTO users
           (user_id, name, email, provider, provider_id, avatar_url,
            bio, location, is_admin)
       VALUES ($1, $2, $3, 'github', $4, $5, $6, $7, $8)
       ON CONFLICT (email) DO UPDATE SET
           name         = EXCLUDED.name,
           provider     = 'github',
           provider_id  = EXCLUDED.provider_id,
           avatar_url   = EXCLUDED.avatar_url,
           bio          = COALESCE(EXCLUDED.bio, users.bio),
           location     = COALESCE(EXCLUDED.location, users.location),
           is_admin     = users.is_admin OR EXCLUDED.is_admin,
           updated_at   = CURRENT_TIMESTAMP
       RETURNING user_id AS "userId", name, email,
                 avatar_url AS "avatarUrl", bio, location,
                 is_admin AS "isAdmin",
                 created_at AS "createdAt", updated_at AS "updatedAt"`,
      [
        crypto.randomUUID(),
        profile.name || profile.login,
        email,
        String(profile.id),
        profile.avatar_url,
        profile.bio,
        profile.location,
        shouldBeAdmin,
      ]
    );

    const user = upsert.rows[0];
    user.isAdmin = !!user.isAdmin;

    // 4. Issue JWT + persist session
    const token = signToken(user);

    req.session.userId = user.userId;
    req.session.token = token;

    // 5. Set cookie (session cookie also carries JWT for convenience)
    res.cookie('lf_token', token, {
      httpOnly: true,
      sameSite: 'lax',
      secure: process.env.NODE_ENV === 'production',
      maxAge: 7 * 24 * 60 * 60 * 1000,
    });

    res.json({ success: true, token, user });
  } catch (err) {
    next(err);
  }
}

/**
 * GET /api/auth/me
 * Returns currently logged in user info (JWT/session based).
 */
async function getMe(req, res, next) {
  try {
    const tokenSource =
      (req.headers.authorization || '').replace(/^Bearer\s+/i, '') ||
      (req.cookies && req.cookies.lf_token) ||
      (req.session && req.session.token) ||
      null;

    let userId = null;

    if (tokenSource) {
      const payload = verifyQuietly(tokenSource);
      if (payload) userId = payload.userId;
    }

    if (!userId && req.user) userId = req.user.userId;
    if (!userId && req.session && req.session.userId) {
      userId = req.session.userId;
    }

    if (!userId) {
      return res.status(401).json({ error: 'Not authenticated' });
    }

    const result = await pool.query(
      `SELECT user_id AS "userId", name, email,
              avatar_url AS "avatarUrl", bio, location,
              is_admin AS "isAdmin",
              created_at AS "createdAt", updated_at AS "updatedAt"
         FROM users WHERE user_id = $1`,
      [userId]
    );

    if (result.rows.length === 0) {
      return res.status(401).json({ error: 'User not found' });
    }

    const user = result.rows[0];
    user.isAdmin = !!user.isAdmin;
    res.json(user);
  } catch (err) {
    next(err);
  }
}

function verifyQuietly(token) {
  try {
    const { verifyToken } = require('../utils/jwtUtil');
    return verifyToken(token);
  } catch {
    return null;
  }
}

/**
 * POST /api/auth/dev-login
 * Allows 1-click login during local development & presentations
 * without requiring GitHub OAuth setup for localhost.
 */
async function devLogin(req, res, next) {
  try {
    if (process.env.NODE_ENV !== 'development') {
      return res.status(403).json({ error: 'Demo login is only available in development' });
    }

    const role = req.body && req.body.role;
    if (role !== 'admin' && role !== 'student') {
      return res.status(400).json({ error: 'role must be admin or student' });
    }

    const userId = role === 'admin'
      ? 'a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11'
      : 'guest-user-123';

    // Ensure user exists in PostgreSQL
    await pool.query(
      `INSERT INTO users (user_id, name, email, avatar_url, provider, is_admin)
       VALUES ($1, $2, $3, $4, 'dev', $5)
       ON CONFLICT (user_id) DO UPDATE
       SET is_admin = $5`,
      [
        userId,
        role === 'admin' ? 'Demo Admin' : 'Demo Student',
        `${role}@learnforge.local`,
        'https://avatars.githubusercontent.com/u/100000?v=4',
        role === 'admin',
      ]
    );

    const userRes = await pool.query(
      `SELECT user_id AS "userId", name, email, avatar_url AS "avatarUrl", is_admin AS "isAdmin"
         FROM users WHERE user_id = $1`,
      [userId]
    );
    const user = userRes.rows[0];
    user.isAdmin = !!user.isAdmin;

    const token = signToken({ userId: user.userId, isAdmin: user.isAdmin });
    req.session.userId = user.userId;
    req.session.token = token;

    const isProd = process.env.NODE_ENV === 'production';
    res.cookie('lf_token', token, {
      httpOnly: true,
      secure: isProd,
      sameSite: 'lax',
      maxAge: 7 * 24 * 60 * 60 * 1000,
    });

    res.json({ success: true, token, user });
  } catch (err) {
    next(err);
  }
}

/**
 * POST /api/auth/logout
 * Clears session / cookie.
 */
async function logout(req, res) {
  req.session.destroy(() => {
    res.clearCookie('lf_token');
    res.clearCookie('connect.sid');
    res.json({ success: true, message: 'Logged out successfully' });
  });
}

module.exports = { githubLogin, devLogin, getMe, logout };
