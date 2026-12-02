const { Pool } = require('pg');
require('dotenv').config();
const fs = require('fs');
const path = require('path');

const pool = new Pool({
  connectionString:
    process.env.DATABASE_URL ||
    'postgresql://postgres:postgres@localhost:5432/learnforge',
  max: 20,
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 10000,
});

pool.on('error', (err) => {
  console.error('❌ Unexpected PostgreSQL pool error:', err.code || err.message);
});

/**
 * Ordered migrations. 001 bootstraps the full Phase 1 schema + seeds,
 * later files add incremental changes (Phase 2 videos table, ...).
 */
const MIGRATIONS = [
  { name: '001_init', file: path.join(__dirname, '..', 'db', 'init.sql') },
  {
    name: '002_videos_table',
    file: path.join(__dirname, '..', 'db', 'migrations', '002_videos_table.sql'),
  },
  {
    name: '003_quizzes_table',
    file: path.join(__dirname, '..', 'db', 'migrations', '003_quizzes_table.sql'),
  },
];

/**
 * Automatic migration runner with a schema_migrations ledger.
 * - Fresh database: runs every migration in order.
 * - Phase 1 database (tables exist but no ledger): marks 001 as applied
 *   without re-running it, then applies anything new (e.g. 002).
 * so a fresh `docker compose up` gives you a fully seeded DB.
 */
async function runMigrations() {
  try {
    await pool.query(`
      CREATE TABLE IF NOT EXISTS schema_migrations (
        name        VARCHAR(100) PRIMARY KEY,
        applied_at  TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      )
    `);

    const appliedRes = await pool.query('SELECT name FROM schema_migrations');
    const applied = new Set(appliedRes.rows.map((r) => r.name));

    const usersExists = await pool.query(
      "SELECT to_regclass('public.users') AS t"
    );
    const schemaBootstrapped = !!usersExists.rows[0].t;

    for (const migration of MIGRATIONS) {
      if (applied.has(migration.name)) continue;

      // Pre-Phase-2 databases already have the 001 schema on disk
      if (
        migration.name === '001_init' &&
        schemaBootstrapped
      ) {
        await pool.query(
          'INSERT INTO schema_migrations (name) VALUES ($1)',
          [migration.name]
        );
        console.log(`↩️  Migration ${migration.name} already present, marked as applied`);
        continue;
      }

      console.log(`⚙️  Running migration ${migration.name}...`);
      const sql = fs.readFileSync(migration.file, 'utf8');
      await pool.query(sql);
      await pool.query(
        'INSERT INTO schema_migrations (name) VALUES ($1)',
        [migration.name]
      );
      console.log(`✅ Migration ${migration.name} applied`);
    }
  } catch (err) {
    console.error('❌ Migration failed:', err.code || err.message);
    throw err;
  }
}

/** Simple connectivity probe used by the health endpoint */
async function checkDbConnection() {
  const res = await pool.query('SELECT NOW() AS now');
  return res.rows[0].now;
}

module.exports = { pool, runMigrations, checkDbConnection };
