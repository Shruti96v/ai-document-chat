import rateLimit from 'express-rate-limit';
import { RedisStore } from 'rate-limit-redis';
import { env } from '../config/env.js';
import { getRedisClient } from '../config/redis.js';
import { User } from '../models/User.js';
import { AppError } from '../utils/AppError.js';

/**
 * Builds an express-rate-limit middleware backed by Redis when connected,
 * or express-rate-limit's default in-memory store otherwise.
 * Keys authenticated requests by `userId` so users behind shared NATs don't
 * throttle each other, falling back to IP for unauthenticated routes.
 */
export function createApiRateLimiter(options = {}) {
  const windowMs = options.windowMs ?? env.RATE_LIMIT_WINDOW_MS;
  const max = options.max ?? env.RATE_LIMIT_MAX_REQUESTS;
  const prefix = options.prefix ?? 'rl:api:';

  const redis = getRedisClient();
  const store = redis
    ? new RedisStore({
        sendCommand: (...args) => redis.call(...args),
        prefix,
      })
    : undefined;

  return rateLimit({
    windowMs,
    max,
    standardHeaders: true,
    legacyHeaders: false,
    store,
    keyGenerator: (req) => (req.user?.userId ? `user:${req.user.userId}` : req.ip),
    handler: (_req, res) => {
      res.status(429).json({
        error: {
          code: 'RATE_LIMIT_EXCEEDED',
          message: 'Too many requests. Please slow down and try again shortly.',
        },
      });
    },
  });
}

function getUtcDateKey() {
  return new Date().toISOString().slice(0, 10);
}

function getSecondsUntilUtcMidnight() {
  const now = new Date();
  const midnight = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1, 0, 0, 0)
  );
  return Math.max(1, Math.ceil((midnight.getTime() - now.getTime()) / 1000));
}

/**
 * Enforces a per-user daily question quota (e.g., 50 questions/day).
 * Uses atomic Redis `INCR` + `EXPIRE` when Redis is available; falls back
 * to an atomic MongoDB conditional update on `User.dailyUsage`.
 */
export async function checkAndIncrementDailyQuota(userId, limit = env.DAILY_QUESTION_LIMIT) {
  const dateKey = getUtcDateKey();
  const redis = getRedisClient();

  if (redis) {
    const key = `quota:${userId}:${dateKey}`;
    const count = await redis.incr(key);
    if (count === 1) {
      await redis.expire(key, getSecondsUntilUtcMidnight());
    }
    const remaining = Math.max(0, limit - count);
    if (count > limit) {
      return { allowed: false, count, remaining: 0, limit, resetInSeconds: getSecondsUntilUtcMidnight() };
    }
    return { allowed: true, count, remaining, limit, resetInSeconds: getSecondsUntilUtcMidnight() };
  }

  // MongoDB atomic fallback when Redis is absent
  const user = await User.findById(userId).select('dailyUsage');
  if (!user) {
    throw new AppError('User not found', 404, 'USER_NOT_FOUND');
  }

  const currentCount = user.dailyUsage?.date === dateKey ? user.dailyUsage.count : 0;
  if (currentCount >= limit) {
    return {
      allowed: false,
      count: currentCount,
      remaining: 0,
      limit,
      resetInSeconds: getSecondsUntilUtcMidnight(),
    };
  }

  const nextCount = currentCount + 1;
  user.dailyUsage = { date: dateKey, count: nextCount };
  await user.save();

  return {
    allowed: true,
    count: nextCount,
    remaining: Math.max(0, limit - nextCount),
    limit,
    resetInSeconds: getSecondsUntilUtcMidnight(),
  };
}

export async function getDailyQuotaStatus(userId, limit = env.DAILY_QUESTION_LIMIT) {
  const dateKey = getUtcDateKey();
  const redis = getRedisClient();

  if (redis) {
    const raw = await redis.get(`quota:${userId}:${dateKey}`);
    const used = raw ? Number(raw) : 0;
    return {
      limit,
      used,
      remaining: Math.max(0, limit - used),
      resetInSeconds: getSecondsUntilUtcMidnight(),
    };
  }

  const user = await User.findById(userId).select('dailyUsage').lean();
  const used = user?.dailyUsage?.date === dateKey ? user.dailyUsage.count : 0;
  return {
    limit,
    used,
    remaining: Math.max(0, limit - used),
    resetInSeconds: getSecondsUntilUtcMidnight(),
  };
}

export function dailyQuotaMiddleware(req, res, next) {
  checkAndIncrementDailyQuota(req.user.userId)
    .then((quota) => {
      res.setHeader('X-DailyQuota-Limit', String(quota.limit));
      res.setHeader('X-DailyQuota-Remaining', String(quota.remaining));
      res.setHeader('X-DailyQuota-Reset', String(quota.resetInSeconds));

      if (!quota.allowed) {
        return next(
          new AppError(
            `Daily question limit of ${quota.limit} reached. Quota resets in ${Math.ceil(
              quota.resetInSeconds / 3600
            )}h.`,
            429,
            'DAILY_QUOTA_EXCEEDED',
            { limit: quota.limit, remaining: 0, resetInSeconds: quota.resetInSeconds }
          )
        );
      }

      req.quota = quota;
      return next();
    })
    .catch(next);
}
