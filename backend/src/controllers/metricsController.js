const axios = require('axios');

const { client: redis } = require('../config/redis');
const { publishToQueue } = require('../config/queue');

// Backend usually runs on the host -> published ports; container names work
// when the API itself is compose-deployed.
const RABBITMQ_MGMT_URL =
  process.env.RABBITMQ_MGMT_URL || 'http://localhost:15672';
const RABBITMQ_USER = process.env.RABBITMQ_MANAGEMENT_USER || 'guest';
const RABBITMQ_PASS = process.env.RABBITMQ_MANAGEMENT_PASS || 'guest';
const QUEUE_NAME = process.env.QUEUE_NAME || 'video_transcode_queue';

/** The exact policy the autoscaler engine enforces - surfaced for the UI */
const SCALE_POLICY = [
  { minQueueDepth: 0, maxQueueDepth: 0, workers: 1, label: 'Baseline' },
  { minQueueDepth: 1, maxQueueDepth: 5, workers: 2, label: 'Light load' },
  { minQueueDepth: 6, maxQueueDepth: 15, workers: 4, label: 'Heavy load' },
  { minQueueDepth: 16, maxQueueDepth: null, workers: 6, label: 'Maximum capacity' },
];

async function fetchQueueStats() {
  try {
    const res = await axios.get(
      `${RABBITMQ_MGMT_URL}/api/queues/%2F/${encodeURIComponent(QUEUE_NAME)}`,
      {
        auth: { username: RABBITMQ_USER, password: RABBITMQ_PASS },
        timeout: 4000,
      }
    );
    return {
      available: true,
      queueDepth: res.data.messages || 0,
      messagesReady: res.data.messages_ready || 0,
      messagesUnacked: res.data.messages_unacknowledged || 0,
      consumers: res.data.consumers || 0,
    };
  } catch (err) {
    console.warn('⚠️  RabbitMQ management API unreachable:', err.message);
    return { available: false, queueDepth: null, consumers: null };
  }
}

async function fetchAutoscalerTelemetry() {
  try {
    if (!redis.isOpen) return { snapshot: null, history: [] };

    const [snapshotRaw, historyRaw] = await Promise.all([
      redis.get('autoscaler:snapshot'),
      redis.lRange('autoscaler:events', -30, -1),
    ]);

    return {
      snapshot: snapshotRaw ? JSON.parse(snapshotRaw) : null,
      history: historyRaw.map((raw) => {
        try {
          return JSON.parse(raw);
        } catch {
          return null;
        }
      }).filter(Boolean),
    };
  } catch {
    return { snapshot: null, history: [] };
  }
}

/* ------------------------------------------------------------------ */
/* GET /api/autoscaler/metrics                                         */
/* ------------------------------------------------------------------ */

async function getMetrics(_req, res, next) {
  try {
    const [queue, telemetry] = await Promise.all([
      fetchQueueStats(),
      fetchAutoscalerTelemetry(),
    ]);

    // Prefer live management-API values; fall back to the autoscaler's
    // last Redis snapshot when the broker API is unreachable.
    const snapshot = telemetry.snapshot || {};
    const queueDepth =
      queue.available && queue.queueDepth !== null
        ? queue.queueDepth
        : snapshot.queueDepth ?? null;
    const activeWorkers = snapshot.activeWorkers ?? null;
    const targetWorkers = snapshot.targetWorkers ?? activeWorkers;

    res.json({
      timestamp: new Date().toISOString(),
      queue: {
        name: QUEUE_NAME,
        available: queue.available,
        depth: queueDepth,
        messagesReady: queue.messagesReady ?? null,
        messagesUnacked: queue.messagesUnacked ?? null,
        consumers: queue.consumers,
      },
      workers: {
        active: activeWorkers,
        target: targetWorkers,
        min: 1,
        max: 6,
        lastAction: snapshot.action || null,
        updatedAt: snapshot.ts || null,
      },
      policy: SCALE_POLICY,
      history: telemetry.history, // "Autoscaling in Action" time-series rows
    });
  } catch (err) {
    next(err);
  }
}

/* ------------------------------------------------------------------ */
/* POST /api/autoscaler/simulate-spike                                 */
/* Queues 10 lightweight synthetic transcode jobs so the audience can  */
/* watch workers scale out live (jobs are safe no-ops for MinIO/DB).   */
/* ------------------------------------------------------------------ */

const SPIKE_JOB_COUNT = 10;

async function simulateTrafficSpike(_req, res, next) {
  try {
    const batchId = `spike-${Date.now()}`;

    for (let index = 1; index <= SPIKE_JOB_COUNT; index += 1) {
      await publishToQueue(QUEUE_NAME, {
        simulate: true,
        batchId,
        index,
        batchSize: SPIKE_JOB_COUNT,
        createdAt: new Date().toISOString(),
      });
    }

    console.log(`🚦 Traffic spike queued: ${SPIKE_JOB_COUNT} jobs (batch ${batchId})`);

    res.json({
      success: true,
      message: `Queued ${SPIKE_JOB_COUNT} simulated video jobs - watch the worker pool scale up`,
      batchId,
      queuedJobs: SPIKE_JOB_COUNT,
    });
  } catch (err) {
    next(err);
  }
}

module.exports = { getMetrics, simulateTrafficSpike };
