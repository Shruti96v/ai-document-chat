import crypto from 'node:crypto';
import { getRedisClient } from '../config/redis.js';
import { env } from '../config/env.js';

/**
 * Bounded in-memory LRU cache with TTL, used automatically when Redis is not
 * configured or unavailable.
 */
class MemoryLruCache {
  constructor(maxEntries = 500) {
    this.maxEntries = maxEntries;
    this.map = new Map();
  }

  get(key) {
    const entry = this.map.get(key);
    if (!entry) return null;
    if (entry.expiresAt && Date.now() > entry.expiresAt) {
      this.map.delete(key);
      return null;
    }
    // Refresh recency
    this.map.delete(key);
    this.map.set(key, entry);
    return entry.value;
  }

  set(key, value, ttlSeconds) {
    if (this.map.has(key)) {
      this.map.delete(key);
    } else if (this.map.size >= this.maxEntries) {
      const oldestKey = this.map.keys().next().value;
      this.map.delete(oldestKey);
    }
    this.map.set(key, {
      value,
      expiresAt: ttlSeconds ? Date.now() + ttlSeconds * 1000 : null,
    });
  }

  clear() {
    this.map.clear();
  }
}

export class CacheService {
  constructor({ memoryMaxEntries = 500, defaultTtlSeconds = env.EMBEDDING_CACHE_TTL_SECONDS } = {}) {
    this.memory = new MemoryLruCache(memoryMaxEntries);
    this.defaultTtlSeconds = defaultTtlSeconds;
  }

  buildEmbeddingKey(providerName, text) {
    const normalized = String(text || '').trim().toLowerCase().replace(/\s+/g, ' ');
    const hash = crypto.createHash('sha256').update(`${providerName}:${normalized}`).digest('hex');
    return `emb:${providerName}:${hash}`;
  }

  async getJson(key) {
    const redis = getRedisClient();
    if (redis) {
      try {
        const raw = await redis.get(key);
        return raw ? JSON.parse(raw) : null;
      } catch {
        // Fall back to in-memory cache on transient Redis errors
      }
    }
    return this.memory.get(key);
  }

  async setJson(key, value, ttlSeconds = this.defaultTtlSeconds) {
    this.memory.set(key, value, ttlSeconds);
    const redis = getRedisClient();
    if (redis) {
      try {
        await redis.set(key, JSON.stringify(value), 'EX', ttlSeconds);
      } catch {
        // Non-fatal: in-memory copy is already stored
      }
    }
  }

  clearMemory() {
    this.memory.clear();
  }
}

export const cacheService = new CacheService();
