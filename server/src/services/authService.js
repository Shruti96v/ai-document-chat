import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { User } from '../models/User.js';
import { env } from '../config/env.js';
import { AppError } from '../utils/AppError.js';

const BCRYPT_ROUNDS = 12;
const MAX_ACTIVE_REFRESH_TOKENS = 5;

function hashToken(token) {
  return crypto.createHash('sha256').update(token).digest('hex');
}

function parseDurationToMs(expr) {
  const match = String(expr).match(/^(\d+)([smhd])$/i);
  if (!match) return 7 * 24 * 60 * 60 * 1000;
  const amount = Number(match[1]);
  const unit = match[2].toLowerCase();
  const multipliers = { s: 1000, m: 60_000, h: 3_600_000, d: 86_400_000 };
  return amount * multipliers[unit];
}

export function signAccessToken(user) {
  return jwt.sign(
    {
      sub: user._id.toString(),
      email: user.email,
      name: user.name,
    },
    env.JWT_ACCESS_SECRET,
    { expiresIn: env.JWT_ACCESS_EXPIRES_IN }
  );
}

export function signRefreshToken(user) {
  return jwt.sign(
    {
      sub: user._id.toString(),
      type: 'refresh',
      jti: crypto.randomUUID(),
    },
    env.JWT_REFRESH_SECRET,
    { expiresIn: env.JWT_REFRESH_EXPIRES_IN }
  );
}

function sanitizeUser(user) {
  return {
    id: user._id.toString(),
    name: user.name,
    email: user.email,
    createdAt: user.createdAt,
  };
}

export async function signup({ name, email, password }) {
  const existing = await User.findOne({ email }).lean();
  if (existing) {
    throw new AppError('An account with this email already exists', 409, 'EMAIL_EXISTS');
  }

  const passwordHash = await bcrypt.hash(password, BCRYPT_ROUNDS);
  const user = new User({ name, email, passwordHash });

  const accessToken = signAccessToken(user);
  const refreshToken = signRefreshToken(user);
  const refreshExpiresAt = new Date(Date.now() + parseDurationToMs(env.JWT_REFRESH_EXPIRES_IN));

  user.refreshTokens = [{ tokenHash: hashToken(refreshToken), expiresAt: refreshExpiresAt }];
  await user.save();

  return {
    user: sanitizeUser(user),
    accessToken,
    refreshToken,
  };
}

export async function login({ email, password }) {
  const user = await User.findOne({ email }).select('+passwordHash +refreshTokens');
  if (!user) {
    throw new AppError('Invalid email or password', 401, 'INVALID_CREDENTIALS');
  }

  const valid = await bcrypt.compare(password, user.passwordHash);
  if (!valid) {
    throw new AppError('Invalid email or password', 401, 'INVALID_CREDENTIALS');
  }

  const accessToken = signAccessToken(user);
  const refreshToken = signRefreshToken(user);
  const refreshExpiresAt = new Date(Date.now() + parseDurationToMs(env.JWT_REFRESH_EXPIRES_IN));

  // Prune expired tokens and cap active sessions per user
  const now = new Date();
  const activeTokens = (user.refreshTokens || [])
    .filter((t) => t.expiresAt > now)
    .slice(-(MAX_ACTIVE_REFRESH_TOKENS - 1));

  activeTokens.push({ tokenHash: hashToken(refreshToken), expiresAt: refreshExpiresAt });
  user.refreshTokens = activeTokens;
  await user.save();

  return {
    user: sanitizeUser(user),
    accessToken,
    refreshToken,
  };
}

/**
 * Rotates refresh tokens on every refresh call: verifies signature, checks
 * stored SHA-256 hash, revokes the used token, and issues a fresh token pair.
 */
export async function refreshSession(refreshToken) {
  if (!refreshToken) {
    throw new AppError('Refresh token is required', 401, 'MISSING_REFRESH_TOKEN');
  }

  let payload;
  try {
    payload = jwt.verify(refreshToken, env.JWT_REFRESH_SECRET);
  } catch {
    throw new AppError('Invalid or expired refresh token', 401, 'INVALID_REFRESH_TOKEN');
  }

  const user = await User.findById(payload.sub).select('+refreshTokens');
  if (!user) {
    throw new AppError('User no longer exists', 401, 'UNAUTHORIZED');
  }

  const incomingHash = hashToken(refreshToken);
  const now = new Date();
  const tokenEntry = (user.refreshTokens || []).find(
    (t) => t.tokenHash === incomingHash && t.expiresAt > now
  );

  if (!tokenEntry) {
    // Possible refresh token reuse attack: revoke all active sessions for safety
    user.refreshTokens = [];
    await user.save();
    throw new AppError('Refresh token has been revoked', 401, 'TOKEN_REVOKED');
  }

  const newAccessToken = signAccessToken(user);
  const newRefreshToken = signRefreshToken(user);
  const refreshExpiresAt = new Date(Date.now() + parseDurationToMs(env.JWT_REFRESH_EXPIRES_IN));

  user.refreshTokens = user.refreshTokens
    .filter((t) => t.tokenHash !== incomingHash && t.expiresAt > now)
    .slice(-(MAX_ACTIVE_REFRESH_TOKENS - 1));
  user.refreshTokens.push({ tokenHash: hashToken(newRefreshToken), expiresAt: refreshExpiresAt });
  await user.save();

  return {
    user: sanitizeUser(user),
    accessToken: newAccessToken,
    refreshToken: newRefreshToken,
  };
}

export async function logout(userId, refreshToken) {
  const user = await User.findById(userId).select('+refreshTokens');
  if (!user) return;

  if (refreshToken) {
    const incomingHash = hashToken(refreshToken);
    user.refreshTokens = (user.refreshTokens || []).filter((t) => t.tokenHash !== incomingHash);
  } else {
    user.refreshTokens = [];
  }
  await user.save();
}

export async function getCurrentUser(userId) {
  const user = await User.findById(userId).lean();
  if (!user) {
    throw new AppError('User not found', 404, 'USER_NOT_FOUND');
  }
  return sanitizeUser(user);
}
