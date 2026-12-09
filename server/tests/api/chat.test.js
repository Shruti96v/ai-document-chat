import { describe, it, expect, beforeEach, vi } from 'vitest';
import request from 'supertest';
import mongoose from 'mongoose';

// Configure offline deterministic providers before ESM imports evaluate env.js
vi.hoisted(() => {
  process.env.LLM_PROVIDER = 'mock';
  process.env.EMBEDDING_PROVIDER = 'local';
  process.env.EMBEDDING_DIMENSIONS = '384';
  process.env.VECTOR_SEARCH_MODE = 'cosine';
  process.env.DAILY_QUESTION_LIMIT = '3';
});

const usersStore = [];
const docsStore = [];
const chunksStore = [];
const chatsStore = [];
const messagesStore = [];

vi.mock('../../src/models/User.js', () => {
  function wrapUser(raw) {
    return {
      ...raw,
      save: vi.fn(async function save() {
        const idx = usersStore.findIndex((u) => u._id.toString() === this._id.toString());
        const snap = {
          _id: this._id,
          name: this.name,
          email: this.email,
          passwordHash: this.passwordHash,
          refreshTokens: this.refreshTokens || [],
          dailyUsage: this.dailyUsage || { date: '', count: 0 },
          createdAt: this.createdAt,
        };
        if (idx >= 0) usersStore[idx] = snap;
        else usersStore.push(snap);
        return this;
      }),
    };
  }
  function User(data) {
    this._id = data._id || new mongoose.Types.ObjectId();
    this.name = data.name;
    this.email = data.email?.toLowerCase();
    this.passwordHash = data.passwordHash;
    this.refreshTokens = data.refreshTokens || [];
    this.dailyUsage = data.dailyUsage || { date: '', count: 0 };
    this.createdAt = new Date();
    this.save = async () => {
      usersStore.push({ ...this });
      return this;
    };
  }
  User.findOne = vi.fn((query) => {
    const match = usersStore.find((u) => u.email === query.email?.toLowerCase());
    const chain = {
      select: vi.fn(() => chain),
      lean: vi.fn(async () => (match ? { ...match } : null)),
      then: (res, rej) => Promise.resolve(match ? wrapUser(match) : null).then(res, rej),
    };
    return chain;
  });
  User.findById = vi.fn((id) => {
    const match = usersStore.find((u) => u._id.toString() === String(id));
    const chain = {
      select: vi.fn(() => chain),
      lean: vi.fn(async () => (match ? { ...match } : null)),
      then: (res, rej) => Promise.resolve(match ? wrapUser(match) : null).then(res, rej),
    };
    return chain;
  });
  return { User };
});

vi.mock('../../src/models/Document.js', () => ({
  Document: {
    countDocuments: vi.fn(async (query) => {
      const ids = (query._id?.$in || []).map(String);
      return docsStore.filter(
        (d) => d.userId.toString() === String(query.userId) && ids.includes(d._id.toString())
      ).length;
    }),
  },
}));

vi.mock('../../src/models/Chunk.js', () => ({
  Chunk: {
    find: vi.fn((query) => ({
      select: vi.fn(() => ({
        lean: vi.fn(async () =>
          chunksStore.filter((c) => {
            if (c.userId.toString() !== String(query.userId)) return false;
            if (query.documentId?.$in) {
              return query.documentId.$in.map(String).includes(c.documentId.toString());
            }
            return true;
          })
        ),
      })),
    })),
  },
}));

vi.mock('../../src/models/Chat.js', () => {
  function wrapChat(raw) {
    return {
      ...raw,
      save: vi.fn(async function save() {
        const idx = chatsStore.findIndex((c) => c._id.toString() === this._id.toString());
        const snap = { ...this };
        if (idx >= 0) chatsStore[idx] = snap;
        else chatsStore.push(snap);
        return this;
      }),
    };
  }

  return {
    Chat: {
      create: vi.fn(async (data) => {
        const doc = {
          _id: new mongoose.Types.ObjectId(),
          userId: data.userId,
          title: data.title || 'New Chat',
          documentIds: data.documentIds || [],
          lastMessageAt: data.lastMessageAt || new Date(),
          createdAt: new Date(),
        };
        chatsStore.push(doc);
        return doc;
      }),
      find: vi.fn((query) => {
        const list = chatsStore.filter((c) => c.userId.toString() === String(query.userId));
        const chain = {
          sort: vi.fn(() => chain),
          populate: vi.fn(() => chain),
          select: vi.fn(() => chain),
          lean: vi.fn(async () => list),
        };
        return chain;
      }),
      findOne: vi.fn((query) => {
        const match = chatsStore.find(
          (c) =>
            c._id.toString() === String(query._id) &&
            c.userId.toString() === String(query.userId)
        );
        const chain = {
          populate: vi.fn(() => chain),
          select: vi.fn(() => chain),
          lean: vi.fn(async () => (match ? { ...match } : null)),
          then: (res, rej) => Promise.resolve(match ? wrapChat(match) : null).then(res, rej),
        };
        return chain;
      }),
      findOneAndDelete: vi.fn(async (query) => {
        const idx = chatsStore.findIndex(
          (c) =>
            c._id.toString() === String(query._id) &&
            c.userId.toString() === String(query.userId)
        );
        if (idx < 0) return null;
        return chatsStore.splice(idx, 1)[0];
      }),
    },
  };
});

vi.mock('../../src/models/Message.js', () => ({
  Message: {
    create: vi.fn(async (data) => {
      const msg = {
        _id: new mongoose.Types.ObjectId(),
        ...data,
        createdAt: new Date(),
      };
      messagesStore.push(msg);
      return msg;
    }),
    find: vi.fn((query) => {
      const list = messagesStore.filter(
        (m) =>
          m.chatId.toString() === String(query.chatId) &&
          m.userId.toString() === String(query.userId)
      );
      const chain = {
        sort: vi.fn(() => chain),
        limit: vi.fn(() => chain),
        select: vi.fn(() => chain),
        lean: vi.fn(async () => [...list]),
      };
      return chain;
    }),
    deleteMany: vi.fn(async () => ({ deletedCount: 0 })),
  },
}));

import { createApp } from '../../src/app.js';
import { LocalEmbeddingProvider } from '../../src/services/providers/localEmbeddingProvider.js';

function parseSseBody(text) {
  const frames = text.split(/\r?\n\r?\n/).filter((f) => f.trim());
  return frames.map((frame) => {
    const lines = frame.split(/\r?\n/);
    const event = lines.find((l) => l.startsWith('event:'))?.slice(6).trim() || 'message';
    const dataStr = lines
      .filter((l) => l.startsWith('data:'))
      .map((l) => l.slice(5).trim())
      .join('\n');
    return { event, data: JSON.parse(dataStr) };
  });
}

describe('Chat & RAG Streaming API (/api/chats)', () => {
  const app = createApp();
  const embedder = new LocalEmbeddingProvider({ dimensions: 384 });
  let accessToken;
  let userId;
  let docId;

  beforeEach(async () => {
    usersStore.length = 0;
    docsStore.length = 0;
    chunksStore.length = 0;
    chatsStore.length = 0;
    messagesStore.length = 0;

    const signupRes = await request(app).post('/api/auth/signup').send({
      name: 'Alan Turing',
      email: 'alan@example.com',
      password: 'EnigmaPassword123',
    });
    accessToken = signupRes.body.accessToken;
    userId = signupRes.body.user.id;

    docId = new mongoose.Types.ObjectId();
    docsStore.push({
      _id: docId,
      userId: new mongoose.Types.ObjectId(userId),
      originalName: 'architecture-guide.pdf',
      status: 'ready',
    });

    const chunkText =
      'The refund policy states that annual subscriptions can be refunded within 30 days of purchase.';
    chunksStore.push({
      _id: new mongoose.Types.ObjectId(),
      userId: new mongoose.Types.ObjectId(userId),
      documentId: docId,
      documentName: 'architecture-guide.pdf',
      pageNumber: 5,
      chunkIndex: 0,
      text: chunkText,
      embedding: await embedder.embedText(chunkText),
    });
  });

  it('requires authentication on chat endpoints', async () => {
    const res = await request(app).get('/api/chats');
    expect(res.status).toBe(401);
  });

  it('creates a chat, streams SSE citations and tokens, persists history, and enforces daily quota', async () => {
    const createRes = await request(app)
      .post('/api/chats')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ title: 'Policy Q&A', documentIds: [docId.toString()] });

    expect(createRes.status).toBe(201);
    const chatId = createRes.body.chat._id;

    // Question 1: streams grounded response + citations
    const sseRes = await request(app)
      .post(`/api/chats/${chatId}/messages`)
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ question: 'What is the refund policy for annual subscriptions?' });

    expect(sseRes.status).toBe(200);
    expect(sseRes.headers['content-type']).toContain('text/event-stream');
    expect(sseRes.headers['x-dailyquota-limit']).toBe('3');
    expect(sseRes.headers['x-dailyquota-remaining']).toBe('2');

    const events = parseSseBody(sseRes.text);
    const citationsEvt = events.find((e) => e.event === 'citations');
    const tokenEvts = events.filter((e) => e.event === 'token');
    const doneEvt = events.find((e) => e.event === 'done');

    expect(citationsEvt).toBeDefined();
    expect(citationsEvt.data.citations[0].documentName).toBe('architecture-guide.pdf');
    expect(citationsEvt.data.citations[0].pageNumber).toBe(5);
    expect(tokenEvts.length).toBeGreaterThan(0);
    expect(doneEvt).toBeDefined();
    expect(doneEvt.data.assistantMessageId).toBeTruthy();

    // Verify history was persisted
    const historyRes = await request(app)
      .get(`/api/chats/${chatId}`)
      .set('Authorization', `Bearer ${accessToken}`);
    expect(historyRes.status).toBe(200);
    expect(historyRes.body.messages.length).toBe(2);
    expect(historyRes.body.messages[1].citations[0].pageNumber).toBe(5);

    // Exhaust remaining daily quota (limit=3)
    await request(app)
      .post(`/api/chats/${chatId}/messages`)
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ question: 'Question 2' });
    await request(app)
      .post(`/api/chats/${chatId}/messages`)
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ question: 'Question 3' });

    const overLimitRes = await request(app)
      .post(`/api/chats/${chatId}/messages`)
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ question: 'Question 4' });

    expect(overLimitRes.status).toBe(429);
    expect(overLimitRes.body.error.code).toBe('DAILY_QUOTA_EXCEEDED');
  });
});
