/**
 * autoscaler.js - LearnForge dynamic worker autoscaling engine
 *
 * Demonstrates Elastic Compute: watches the RabbitMQ transcode queue depth
 * every 5 seconds and spawns/kills ffmpeg worker child processes
 * (`src/worker.js`) according to this policy:
 *
 *     queue depth = 0        -> 1 worker  (baseline)
 *     queue depth 1 - 5      -> 2 workers
 *     queue depth 6 - 15     -> 4 workers
 *     queue depth > 15       -> 6 workers (max capacity)
 *
 * Live telemetry (queue depth, active workers, timestamp, scale action) is
 * written to Redis (`autoscaler:snapshot`, `autoscaler:events`) for the
 * /api/autoscaler/metrics dashboard endpoint, with an in-memory fallback
 * when Redis is unavailable.
 */

require('dotenv').config();

const { fork } = require('child_process');
const path = require('path');

const WORKER_SCRIPT = path.join(__dirname, 'worker.js');

const RABBITMQ_MGMT_URL =
  process.env.RABBITMQ_MGMT_URL || 'http://rabbitmq:15672';
const RABBITMQ_USER = process.env.RABBITMQ_MANAGEMENT_USER || 'guest';
const RABBITMQ_PASS = process.env.RABBITMQ_MANAGEMENT_PASS || 'guest';
const QUEUE_NAME = process.env.QUEUE_NAME || 'video_transcode_queue';

const REDIS_URL = process.env.REDIS_URL || 'redis://redis:6379';
const POLL_INTERVAL_MS = parseInt(process.env.AUTOSCALER_POLL_MS || '5000', 10);
const EVENT_HISTORY_MAX = 200;

/* ------------------------------------------------------------------ */
/* Scaling policy                                                      */
/* ------------------------------------------------------------------ */

function desiredWorkerCount(queueDepth) {
  if (queueDepth <= 0) return 1;
  if (queueDepth <= 5) return 2;
  if (queueDepth <= 15) return 4;
  return 6;
}

/* ------------------------------------------------------------------ */
/* Redis telemetry (optional - degrades to in-memory buffer)           */
/* ------------------------------------------------------------------ */

let redisClient = null;

async function connectRedis() {
  try {
    const redis = require('redis');
    redisClient = redis.createClient({ url: REDIS_URL });
    redisClient.on('error', () => {});
    await redisClient.connect();
    console.log(`✅ Autoscaler telemetry -> Redis (${REDIS_URL})`);
  } catch {
    redisClient = null;
    console.warn('⚠️  Redis unavailable - keeping telemetry in memory only');
  }
}

async function publishTelemetry(snapshot) {
  // Always keep the local ring buffer so the engine works without Redis
  memoryHistory.push(snapshot);
  if (memoryHistory.length > EVENT_HISTORY_MAX) memoryHistory.shift();
  latestSnapshot = snapshot;

  if (!redisClient) return;
  try {
    const multi = redisClient.multi();
    multi.set('autoscaler:snapshot', JSON.stringify(snapshot));
    multi.rPush('autoscaler:events', JSON.stringify(snapshot));
    multi.lTrim('autoscaler:events', -EVENT_HISTORY_MAX, -1);
    await multi.exec();
  } catch {
    /* telemetry write failures must never break scaling */
  }
}

const memoryHistory = [];
let latestSnapshot = null;

/* ------------------------------------------------------------------ */
/* RabbitMQ Management API polling                                     */
/* ------------------------------------------------------------------ */

async function fetchQueueStats() {
  const url = `${RABBITMQ_MGMT_URL}/api/queues/%2F/${encodeURIComponent(QUEUE_NAME)}`;
  const auth = Buffer.from(`${RABBITMQ_USER}:${RABBITMQ_PASS}`).toString('base64');

  try {
    const res = await fetch(url, {
      headers: { Authorization: `Basic ${auth}` },
      signal: AbortSignal.timeout(4000),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    return {
      queueDepth: data.messages || 0,
      consumers: data.consumers || 0,
      messagesReady: data.messages_ready || 0,
      messagesUnacked: data.messages_unacknowledged || 0,
    };
  } catch (err) {
    console.warn(`⚠️  Could not read queue stats: ${err.message}`);
    return null;
  }
}

/* ------------------------------------------------------------------ */
/* Worker child-process pool                                           */
/* ------------------------------------------------------------------ */

/** @type {import('child_process').ChildProcess[]} */
let workers = [];

function spawnWorker() {
  const child = fork(WORKER_SCRIPT, [], {
    stdio: 'inherit', // ffmpeg/worker logs stream into this container's stdout
  });
  console.log(`🚀 Spawned worker pid=${child.pid} (pool size will be ${workers.length + 1})`);
  child.on('exit', (code, signal) => {
    workers = workers.filter((w) => w !== child);
    console.log(
      `💀 Worker pid=${child.pid} exited (code=${code}, signal=${signal || '-'}). Pool: ${workers.length}`
    );
  });
  workers.push(child);
  return child;
}

function killOldestWorker() {
  const victim = workers.shift();
  if (victim) {
    console.log(`🛑 Stopping worker pid=${victim.pid}`);
    victim.kill('SIGTERM');
  }
}

/**
 * Reconcile actual pool size towards the policy target.
 * Scale-out is instant; scale-in removes one worker per tick to let any
 * running transcode finish gracefully.
 */
function reconcile(target, reason) {
  while (workers.length < target) spawnWorker();
  while (workers.length > target) killOldestWorker();
}

/* ------------------------------------------------------------------ */
/* Main polling loop                                                   */
/* ------------------------------------------------------------------ */

let lastAction = 'boot';
let tick = 0;

async function evaluate() {
  tick += 1;
  const stats = await fetchQueueStats();

  if (!stats) {
    lastAction = 'stats-unavailable';
    return;
  }

  const target = desiredWorkerCount(stats.queueDepth);
  const before = workers.length;
  let action = `steady @ ${target} worker${target === 1 ? '' : 's'}`;

  if (before !== target) {
    action =
      target > before
        ? `SCALE UP ${before} -> ${target} (queue depth ${stats.queueDepth})`
        : `SCALE DOWN ${before} -> ${target} (queue drained)`;
    console.log(`${target > before ? '📈' : '📉'} ${action}`);
    reconcile(target, action);
    lastAction = action;
  }

  await publishTelemetry({
    ts: new Date().toISOString(),
    tick,
    queueDepth: stats.queueDepth,
    consumers: stats.consumers,
    activeWorkers: workers.length,
    targetWorkers: target,
    action: lastAction,
  });

  if (tick % 12 === 0 || before !== target) {
    console.log(
      `📊 [tick ${tick}] queue=${stats.queueDepth} workers=${workers.length}/${target} consumers=${stats.consumers}`
    );
  }
}

/* ------------------------------------------------------------------ */
/* Lifecycle                                                           */
/* ------------------------------------------------------------------ */

let shuttingDown = false;

async function shutdown(signal) {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(`\n👋 ${signal} received - stopping pool of ${workers.length} workers...`);
  while (workers.length > 0) killOldestWorker();
  setTimeout(() => process.exit(0), 1500); // give children a moment to exit
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));

(async function main() {
  console.log('🌐 LearnForge Autoscaling Engine starting');
  console.log(`   Management API: ${RABBITMQ_MGMT_URL}`);
  console.log(`   Queue:          ${QUEUE_NAME}`);
  console.log(`   Poll interval:  ${POLL_INTERVAL_MS}ms`);
  console.log('   Policy:         0 jobs -> 1 | 1-5 -> 2 | 6-15 -> 4 | >15 -> 6');

  await connectRedis();
  await evaluate();
  setInterval(() => {
    if (!shuttingDown) evaluate().catch((err) => console.error('❌ Tick failed:', err.message));
  }, POLL_INTERVAL_MS);
})();
