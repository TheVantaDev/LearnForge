const amqp = require('amqplib');
require('dotenv').config();

const RABBITMQ_URL =
  process.env.RABBITMQ_URL || 'amqp://guest:guest@localhost:5672';
const DEFAULT_QUEUE = process.env.QUEUE_NAME || 'video_transcode_queue';

let connection = null;
let channel = null;
let connecting = null; // in-flight connect promise (dedupes concurrent calls)
let reconnectTimer = null;
let shuttingDown = false;

function scheduleReconnect() {
  if (reconnectTimer || shuttingDown) return;
  reconnectTimer = setTimeout(async () => {
    reconnectTimer = null;
    console.log('⚠️  RabbitMQ: attempting to reconnect...');
    await connectQueue();
  }, 3000);
}

async function connectQueue() {
  if (channel) return channel;
  if (connecting) return connecting;

  connecting = (async () => {
    try {
      connection = await amqp.connect(RABBITMQ_URL, {
        heartbeat: 10,
      });

      connection.on('error', (err) =>
        console.error('❌ RabbitMQ connection error:', err.code || err.message)
      );
      connection.on('close', () => {
        console.warn('⚠️  RabbitMQ connection closed');
        channel = null;
        connection = null;
        if (!shuttingDown) scheduleReconnect();
      });

      channel = await connection.createChannel();

      channel.on('error', (err) =>
        console.error('❌ RabbitMQ channel error:', err.code || err.message)
      );
      channel.on('close', () => {
        channel = null;
      });

      // Durable queue survives broker restarts
      await channel.assertQueue(DEFAULT_QUEUE, { durable: true });

      console.log(`✅ RabbitMQ connected - queue "${DEFAULT_QUEUE}" asserted`);
      return channel;
    } catch (err) {
      console.error(
        '❌ RabbitMQ connection failed:',
        err.code || err.message
      );
      channel = null;
      connection = null;
      if (!shuttingDown) scheduleReconnect();
      return null;
    } finally {
      connecting = null;
    }
  })();

  return connecting;
}

/**
 * Publish a JSON job message. Messages are persistent so they survive
 * a broker restart while waiting for the transcode worker.
 */
async function publishToQueue(queueName, data) {
  const queue = queueName || DEFAULT_QUEUE;
  const ch = channel || (await connectQueue());

  if (!ch) {
    throw new Error('RabbitMQ is unavailable - cannot publish message');
  }

  // Re-assert in case we are pointed at a fresh broker after reconnect
  await ch.assertQueue(queue, { durable: true });
  return ch.sendToQueue(
    queue,
    Buffer.from(JSON.stringify(data)),
    { persistent: true }
  );
}

/** True when a live channel exists (used by /api/health) */
function isQueueConnected() {
  return !!channel;
}

async function closeQueue() {
  shuttingDown = true;
  if (reconnectTimer) {
    clearTimeout(reconnectTimer);
    reconnectTimer = null;
  }
  try {
    if (channel) await channel.close();
    if (connection) await connection.close();
  } catch {
    /* ignore shutdown races */
  }
}

module.exports = { connectQueue, publishToQueue, isQueueConnected, closeQueue };
