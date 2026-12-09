import * as authService from '../services/authService.js';
import { getDailyQuotaStatus } from '../middleware/rateLimiter.js';
import { env } from '../config/env.js';

function getRefreshCookieOptions() {
  return {
    httpOnly: true,
    secure: env.NODE_ENV === 'production',
    // SameSite=None (with Secure in prod) lets split-domain Vercel + Render deployments send refresh cookies
    sameSite: env.NODE_ENV === 'production' ? 'none' : 'lax',
    path: '/api/auth',
  };
}

function setRefreshCookie(res, refreshToken) {
  res.cookie('refreshToken', refreshToken, {
    ...getRefreshCookieOptions(),
    maxAge: 7 * 24 * 60 * 60 * 1000,
  });
}

export async function signup(req, res) {
  const result = await authService.signup(req.body);
  setRefreshCookie(res, result.refreshToken);
  const quota = await getDailyQuotaStatus(result.user.id);

  res.status(201).json({
    user: result.user,
    accessToken: result.accessToken,
    refreshToken: result.refreshToken,
    quota,
  });
}

export async function login(req, res) {
  const result = await authService.login(req.body);
  setRefreshCookie(res, result.refreshToken);
  const quota = await getDailyQuotaStatus(result.user.id);

  res.json({
    user: result.user,
    accessToken: result.accessToken,
    refreshToken: result.refreshToken,
    quota,
  });
}

export async function refresh(req, res) {
  const incomingToken = req.cookies?.refreshToken || req.body?.refreshToken;
  const result = await authService.refreshSession(incomingToken);
  setRefreshCookie(res, result.refreshToken);

  res.json({
    user: result.user,
    accessToken: result.accessToken,
    refreshToken: result.refreshToken,
  });
}

export async function logout(req, res) {
  const incomingToken = req.cookies?.refreshToken || req.body?.refreshToken;
  await authService.logout(req.user.userId, incomingToken);
  res.clearCookie('refreshToken', getRefreshCookieOptions());
  res.json({ message: 'Logged out successfully' });
}

export async function me(req, res) {
  const [user, quota] = await Promise.all([
    authService.getCurrentUser(req.user.userId),
    getDailyQuotaStatus(req.user.userId),
  ]);
  res.json({ user, quota });
}
