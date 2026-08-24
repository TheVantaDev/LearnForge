const redis = require('redis');
require('dotenv').config();

const client = redis.createClient({
  url: process.env.REDIS_URL || 'redis://localhost:6379',
  socket: {
    reconnectStrategy: (retries) => {
      if (retries > 20) {
        console.error('❌ Redis: giving up after 20 reconnect attempts');
        return new Error('Redis reconnection limit reached');
      }
      // Exponential backoff capped at 3s
      return Math.min(retries * 100, 3000);
    },
    connectTimeout: 10000,
  },
});

client.on('connect', () => console.log('🔄 Redis: connecting...'));
client.on('ready', () => console.log('✅ Redis: connected and ready'));
client.on('reconnecting', () => console.log('⚠️  Redis: reconnecting...'));
client.on('end', () => console.log('❌ Redis: connection closed'));
client.on('error', (err) =>
  console.error('❌ Redis error:', err.code || err.message)
);

/** Connect lazily so a missing Redis never crashes the API server */
async function connectRedis() {
  if (!client.isOpen) {
    try {
      await client.connect();
      return true;
    } catch (err) {
      console.error(
        '❌ Redis connection failed - continuing without cache:',
        err.code || err.message
      );
      return false;
    }
  }
  return true;
}

/**
 * Cache helper that degrades gracefully when Redis is unavailable.
 */
const cache = {
  async get(key) {
    try {
      if (!client.isOpen) return null;
      const raw = await client.get(key);
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  },
  async set(key, value, ttlSeconds = 300) {
    try {
      if (!client.isOpen) return;
      await client.set(key, JSON.stringify(value), { EX: ttlSeconds });
    } catch {
      /* cache write failures must never break the request */
    }
  },
  async del(...keys) {
    try {
      if (!client.isOpen) return;
      await client.del(keys);
    } catch {
      /* ignore */
    }
  },
};

module.exports = { client, connectRedis, cache };
