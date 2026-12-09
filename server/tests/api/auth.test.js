import { describe, it, expect, beforeEach, vi } from 'vitest';
import request from 'supertest';
import mongoose from 'mongoose';

// In-memory User collection mock so API tests run deterministically offline
const usersStore = [];

vi.mock('../../src/models/User.js', () => {
  function wrapUserDoc(raw) {
    return {
      ...raw,
      save: vi.fn(async function save() {
        const idx = usersStore.findIndex((u) => u._id.toString() === this._id.toString());
        const snapshot = {
          _id: this._id,
          name: this.name,
          email: this.email,
          passwordHash: this.passwordHash,
          refreshTokens: this.refreshTokens || [],
          dailyUsage: this.dailyUsage || { date: '', count: 0 },
          createdAt: this.createdAt,
        };
        if (idx >= 0) usersStore[idx] = snapshot;
        else usersStore.push(snapshot);
        return this;
      }),
    };
  }

  function UserCtor(data) {
    this._id = data._id || new mongoose.Types.ObjectId();
    this.name = data.name;
    this.email = data.email?.toLowerCase();
    this.passwordHash = data.passwordHash;
    this.refreshTokens = data.refreshTokens || [];
    this.dailyUsage = data.dailyUsage || { date: '', count: 0 };
    this.createdAt = new Date();
    this.save = async () => {
      const idx = usersStore.findIndex((u) => u._id.toString() === this._id.toString());
      const snapshot = {
        _id: this._id,
        name: this.name,
        email: this.email,
        passwordHash: this.passwordHash,
        refreshTokens: this.refreshTokens,
        dailyUsage: this.dailyUsage,
        createdAt: this.createdAt,
      };
      if (idx >= 0) usersStore[idx] = snapshot;
      else usersStore.push(snapshot);
      return this;
    };
  }

  UserCtor.findOne = vi.fn((query) => {
    const match = usersStore.find((u) => u.email === query.email?.toLowerCase());
    const doc = match ? wrapUserDoc(match) : null;
    const chain = {
      select: vi.fn(() => chain),
      lean: vi.fn(async () => (match ? { ...match } : null)),
      then: (resolve, reject) => Promise.resolve(doc).then(resolve, reject),
    };
    return chain;
  });

  UserCtor.findById = vi.fn((id) => {
    const match = usersStore.find((u) => u._id.toString() === String(id));
    const doc = match ? wrapUserDoc(match) : null;
    const chain = {
      select: vi.fn(() => chain),
      lean: vi.fn(async () => (match ? { ...match } : null)),
      then: (resolve, reject) => Promise.resolve(doc).then(resolve, reject),
    };
    return chain;
  });

  return { User: UserCtor };
});

import { createApp } from '../../src/app.js';

describe('Auth API (/api/auth)', () => {
  const app = createApp();

  beforeEach(() => {
    usersStore.length = 0;
  });

  it('rejects invalid signup input with 400 VALIDATION_ERROR', async () => {
    const res = await request(app).post('/api/auth/signup').send({
      name: 'A',
      email: 'not-an-email',
      password: '123',
    });

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('registers a new user, hashes password, and enforces protected route access', async () => {
    const signupRes = await request(app).post('/api/auth/signup').send({
      name: 'Ada Lovelace',
      email: 'ada@example.com',
      password: 'StrongPassword123',
    });

    expect(signupRes.status).toBe(201);
    expect(signupRes.body.user.email).toBe('ada@example.com');
    expect(signupRes.body.user.passwordHash).toBeUndefined();
    expect(signupRes.body.accessToken).toBeTruthy();
    expect(signupRes.body.refreshToken).toBeTruthy();

    // Duplicate email rejected
    const dupRes = await request(app).post('/api/auth/signup').send({
      name: 'Ada 2',
      email: 'ada@example.com',
      password: 'StrongPassword123',
    });
    expect(dupRes.status).toBe(409);

    // Unauthenticated /me rejected
    const unauthRes = await request(app).get('/api/auth/me');
    expect(unauthRes.status).toBe(401);

    // Authenticated /me succeeds
    const meRes = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${signupRes.body.accessToken}`);
    expect(meRes.status).toBe(200);
    expect(meRes.body.user.email).toBe('ada@example.com');
    expect(meRes.body.quota).toHaveProperty('remaining');
  });

  it('logs in and rotates refresh tokens while revoking reused tokens', async () => {
    await request(app).post('/api/auth/signup').send({
      name: 'Grace Hopper',
      email: 'grace@example.com',
      password: 'CompilerPassword99',
    });

    const badLogin = await request(app).post('/api/auth/login').send({
      email: 'grace@example.com',
      password: 'WrongPassword',
    });
    expect(badLogin.status).toBe(401);

    const loginRes = await request(app).post('/api/auth/login').send({
      email: 'grace@example.com',
      password: 'CompilerPassword99',
    });
    expect(loginRes.status).toBe(200);
    const oldRefresh = loginRes.body.refreshToken;

    // First refresh succeeds and rotates token
    const refreshRes = await request(app)
      .post('/api/auth/refresh')
      .send({ refreshToken: oldRefresh });
    expect(refreshRes.status).toBe(200);
    expect(refreshRes.body.accessToken).toBeTruthy();
    expect(refreshRes.body.refreshToken).not.toBe(oldRefresh);

    // Reusing old refresh token fails with 401 TOKEN_REVOKED
    const reuseRes = await request(app)
      .post('/api/auth/refresh')
      .send({ refreshToken: oldRefresh });
    expect(reuseRes.status).toBe(401);
    expect(reuseRes.body.error.code).toBe('TOKEN_REVOKED');
  });
});
