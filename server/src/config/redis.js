import Redis from 'ioredis';
import { env } from './env.js';

let redisClient = null;
let redisAvailable = false;

/**
 * Initializes an optional Redis connection.
 * Design decision: Redis improves distributed rate-limiting, daily quota tracking,
 * and shared embedding cache across instances, but local development or single-node
 * deployments without Redis gracefully degrade to in-memory stores.
 */
export async function initRedis(redisUrl = env.REDIS_URL) {
  if (!redisUrl) {
    return null;
  }

  try {
    const client = new Redis(redisUrl, {
      maxRetriesPerRequest: 2,
      enableReadyCheck: true,
      lazyConnect: true,
      retryStrategy(times) {
        if (times > 3) return null;
        return Math.min(times * 200, 1000);
      },
    });

    client.on('error', (err) => {
      if (redisAvailable) {
        console.warn('[Redis] Connection error, falling back where needed:', err.message);
      }
      redisAvailable = false;
    });

    client.on('ready', () => {
      redisAvailable = true;
    });

    await client.connect();
    await client.ping();
    redisClient = client;
    redisAvailable = true;
    console.log('[Redis] Connected successfully');
    return redisClient;
  } catch (err) {
    console.warn(`[Redis] Unavailable (${err.message}). Using in-memory fallback.`);
    redisClient = null;
    redisAvailable = false;
    return null;
  }
}

export function getRedisClient() {
  return redisAvailable ? redisClient : null;
}

export async function closeRedis() {
  if (redisClient) {
    await redisClient.quit();
    redisClient = null;
    redisAvailable = false;
  }
}
