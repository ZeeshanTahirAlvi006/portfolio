import Redis from 'ioredis';
import { env } from './env';

let redisClient: Redis | null = null;
let isRedisAvailable = false;

if (env.REDIS_URL) {
  try {
    redisClient = new Redis(env.REDIS_URL, {
      maxRetriesPerRequest: 1,
      retryStrategy(times) {
        if (times > 3) {
          // Cease retrying if Redis is not responding to avoid log spam
          return null;
        }
        return Math.min(times * 100, 1000);
      },
      connectTimeout: 3000,
      lazyConnect: false,
    });

    redisClient.on('connect', () => {
      isRedisAvailable = true;
      console.log('[Cache] Redis client connected');
    });

    redisClient.on('error', (err) => {
      isRedisAvailable = false;
      // Controlled log, will fallback to in-memory/MongoDB per DI-003
      console.warn('[Cache] Redis error (falling back to Mongo/in-memory):', err.message);
    });

    redisClient.on('close', () => {
      isRedisAvailable = false;
    });
  } catch (err) {
    console.warn('[Cache] Failed to initialize Redis client, falling back to in-memory cache:', err);
    redisClient = null;
    isRedisAvailable = false;
  }
}

export function getRedisClient(): Redis | null {
  return isRedisAvailable ? redisClient : null;
}

export async function disconnectRedis(): Promise<void> {
  if (redisClient) {
    try {
      await redisClient.quit();
      console.log('[Cache] Redis disconnected gracefully');
    } catch (err) {
      console.error('[Cache] Error quitting Redis client:', err);
    }
  }
}
