import { getRedisClient } from '../config/redis';
import { env } from '../config/env';

interface CacheEntry<T> {
  value: T;
  expiresAt: number;
}

const memoryStore = new Map<string, CacheEntry<unknown>>();

export const cache = {
  async get<T>(key: string): Promise<T | null> {
    const redis = getRedisClient();
    if (redis) {
      try {
        const raw = await redis.get(key);
        if (raw !== null) {
          return JSON.parse(raw) as T;
        }
      } catch (err) {
        // Enforce DI-003: Redis failure must fall through to in-memory or DB
        console.warn(`[Cache] Redis GET failed for key "${key}", falling through:`, err);
      }
    }

    // In-memory fallback
    const entry = memoryStore.get(key);
    if (!entry) return null;

    if (Date.now() > entry.expiresAt) {
      memoryStore.delete(key);
      return null;
    }

    return entry.value as T;
  },

  async set<T>(key: string, value: T, ttlSeconds: number = env.CACHE_TTL_SECONDS): Promise<void> {
    const redis = getRedisClient();
    if (redis) {
      try {
        const stringified = JSON.stringify(value);
        await redis.set(key, stringified, 'EX', ttlSeconds);
      } catch (err) {
        // Enforce DI-003: non-critical cache write error must not crash
        console.warn(`[Cache] Redis SET failed for key "${key}":`, err);
      }
    }

    // Always maintain in-memory store for fallback parity
    memoryStore.set(key, {
      value,
      expiresAt: Date.now() + ttlSeconds * 1000,
    });
  },

  async del(key: string): Promise<void> {
    const redis = getRedisClient();
    if (redis) {
      try {
        await redis.del(key);
      } catch (err) {
        console.warn(`[Cache] Redis DEL failed for key "${key}":`, err);
      }
    }
    memoryStore.delete(key);
  },

  async clear(): Promise<void> {
    const redis = getRedisClient();
    if (redis) {
      try {
        // Flush keys matching portfolio prefix or flushdb
        const keys = await redis.keys('portfolio:*');
        if (keys.length > 0) {
          await redis.del(...keys);
        }
      } catch (err) {
        console.warn('[Cache] Redis clear failed:', err);
      }
    }
    memoryStore.clear();
  },
};
