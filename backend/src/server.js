require('dotenv').config();

const express = require('express');
const cors = require('cors');
const morgan = require('morgan');
const cookieParser = require('cookie-parser');
const session = require('express-session');

const { pool, runMigrations } = require('./config/db');
const { client, connectRedis } = require('./config/redis');
const RedisStore = require('connect-redis').default;
const { ensureBucket } = require('./config/s3');
const {
  connectQueue,
  isQueueConnected,
  closeQueue,
} = require('./config/queue');

const authRoutes = require('./routes/authRoutes');
const courseRoutes = require('./routes/courseRoutes');
const progressRoutes = require('./routes/progressRoutes');
const streakRoutes = require('./routes/streakRoutes');
const usersRoutes = require('./routes/usersRoutes');
const videoRoutes = require('./routes/videoRoutes');
const quizRoutes = require('./routes/quizRoutes');
const recommendationRoutes = require('./routes/recommendationRoutes');
const metricsRoutes = require('./routes/metricsRoutes');

const { notFound, errorHandler } = require('./middleware/error');

const app = express();
const PORT = process.env.PORT || 5000;

/* ------------------------------------------------------------------ */
/* CORS                                                                */
/* ------------------------------------------------------------------ */
const allowedOrigins = (
  process.env.CORS_ORIGINS ||
  'http://localhost:3000,http://localhost:5173'
)
  .split(',')
  .map((o) => o.trim())
  .filter(Boolean);

app.use(
  cors({
    origin(origin, callback) {
      // Allow non-browser tools (curl, Postman) with no Origin header
      if (!origin || allowedOrigins.includes(origin)) {
        return callback(null, true);
      }
      return callback(new Error(`CORS blocked for origin: ${origin}`));
    },
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization'],
  })
);

/* ------------------------------------------------------------------ */
/* Core middleware                                                     */
/* ------------------------------------------------------------------ */
app.use(morgan(process.env.NODE_ENV === 'production' ? 'combined' : 'dev'));
app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: true }));
app.use(cookieParser());

// Sessions backed by Redis (graceful degradation handled by redis client)
app.use(
  session({
    store: new RedisStore({ client }),
    name: 'learnforge.sid',
    secret: process.env.JWT_SECRET || 'learnforge-dev-secret',
    resave: false,
    saveUninitialized: false,
    cookie: {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      maxAge: 7 * 24 * 60 * 60 * 1000, // 7 days
    },
  })
);

/* ------------------------------------------------------------------ */
/* Routes                                                              */
/* ------------------------------------------------------------------ */
app.get('/api/health', async (_req, res) => {
  const health = { status: 'ok', service: 'learnforge-backend' };
  try {
    await pool.query('SELECT 1');
    health.database = 'connected';
  } catch {
    health.database = 'disconnected';
    health.status = 'degraded';
  }
  health.redis = client.isOpen ? 'connected' : 'disconnected';
  health.queue = isQueueConnected() ? 'connected' : 'disconnected';
  res.json(health);
});

app.use('/api/auth', authRoutes);
app.use('/api/courses', courseRoutes);
app.use('/api/progress', progressRoutes);
app.use('/api/streaks', streakRoutes);
app.use('/api/users', usersRoutes);
app.use('/api/videos', videoRoutes);
app.use('/api/quizzes', quizRoutes);
app.use('/api/recommendations', recommendationRoutes);
app.use('/api/autoscaler', metricsRoutes);

app.use(notFound);
app.use(errorHandler);

/* ------------------------------------------------------------------ */
/* Boot                                                                */
/* ------------------------------------------------------------------ */
async function start() {
  const redisOk = await connectRedis();
  if (redisOk) console.log('✅ Connected to Redis');
  else console.warn('⚠️  Running without Redis cache (sessions may be limited)');

  try {
    await runMigrations();
    console.log('✅ Connected to PostgreSQL');
  } catch (err) {
    console.error(
      '❌ PostgreSQL unreachable - verify `docker compose up -d`:',
      err.code || err.message
    );
    process.exit(1);
  }

  // Phase 2: object storage + message queue (both non-fatal if down)
  await ensureBucket();

  const queueOk = await connectQueue();
  if (queueOk) console.log('✅ RabbitMQ ready for transcode jobs');
  else console.warn('⚠️  RabbitMQ unavailable - video queueing will retry');

  app.listen(PORT, () => {
    console.log(`🚀 LearnForge backend running on http://localhost:${PORT}`);
    console.log(`   CORS origins: ${allowedOrigins.join(', ')}`);
  });
}

start();
