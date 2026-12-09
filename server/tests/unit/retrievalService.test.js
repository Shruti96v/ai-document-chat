import { describe, it, expect, vi, beforeEach } from 'vitest';
import mongoose from 'mongoose';
import { RetrievalService } from '../../src/services/retrievalService.js';
import { EmbeddingService } from '../../src/services/embeddingService.js';
import { CacheService } from '../../src/services/cacheService.js';
import { VectorSearchService } from '../../src/services/vectorSearchService.js';
import { LocalEmbeddingProvider } from '../../src/services/providers/localEmbeddingProvider.js';

describe('RetrievalService', () => {
  const userId = new mongoose.Types.ObjectId().toString();
  const docA = new mongoose.Types.ObjectId();
  const docB = new mongoose.Types.ObjectId();
  let provider;
  let cache;
  let embeddingService;
  let storedChunks;

  beforeEach(async () => {
    provider = new LocalEmbeddingProvider({ dimensions: 384 });
    cache = new CacheService({ memoryMaxEntries: 50, defaultTtlSeconds: 60 });
    embeddingService = new EmbeddingService({ provider, cache });

    const texts = [
      {
        _id: new mongoose.Types.ObjectId(),
        documentId: docA,
        documentName: 'employee-handbook.pdf',
        pageNumber: 4,
        chunkIndex: 0,
        text: 'Employees receive 20 days of paid annual vacation leave and 10 paid sick days per calendar year.',
      },
      {
        _id: new mongoose.Types.ObjectId(),
        documentId: docB,
        documentName: 'security-policy.pdf',
        pageNumber: 2,
        chunkIndex: 0,
        text: 'All production databases must use TLS 1.3 encryption in transit and AES-256 encryption at rest.',
      },
      {
        _id: new mongoose.Types.ObjectId(),
        documentId: docB,
        documentName: 'security-policy.pdf',
        pageNumber: 7,
        chunkIndex: 1,
        text: 'JWT access tokens expire after 15 minutes and refresh tokens are rotated on every use.',
      },
    ];

    const embeddings = await provider.embedBatch(texts.map((t) => t.text));
    storedChunks = texts.map((item, idx) => ({ ...item, embedding: embeddings[idx] }));
  });

  function createMockChunkModel(chunks) {
    return {
      find: vi.fn((query) => ({
        select: vi.fn(() => ({
          lean: vi.fn(async () => {
            if (query.documentId?.$in) {
              const allowed = query.documentId.$in.map((id) => id.toString());
              return chunks.filter((c) => allowed.includes(c.documentId.toString()));
            }
            return chunks;
          }),
        })),
      })),
    };
  }

  it('retrieves the most relevant chunk with citation metadata and caches query embeddings', async () => {
    const chunkModel = createMockChunkModel(storedChunks);
    const vectorSearch = new VectorSearchService({ chunkModel, mode: 'cosine' });
    const retrieval = new RetrievalService({
      embeddingService,
      vectorSearchService: vectorSearch,
      defaultTopK: 2,
      minScore: 0.05,
    });

    const first = await retrieval.retrieveRelevantChunks({
      userId,
      question: 'How many paid vacation days do employees receive?',
    });

    expect(first.embeddingCached).toBe(false);
    expect(first.chunks.length).toBeGreaterThan(0);
    expect(first.chunks[0].documentName).toBe('employee-handbook.pdf');
    expect(first.chunks[0].pageNumber).toBe(4);
    expect(first.chunks[0].snippet).toContain('20 days');

    // Second call with different casing/whitespace hits the embedding cache
    const second = await retrieval.retrieveRelevantChunks({
      userId,
      question: '  how many PAID vacation days do employees receive? ',
    });
    expect(second.embeddingCached).toBe(true);
    expect(second.chunks[0].documentName).toBe('employee-handbook.pdf');
  });

  it('scopes vector search to specified documentIds', async () => {
    const chunkModel = createMockChunkModel(storedChunks);
    const vectorSearch = new VectorSearchService({ chunkModel, mode: 'cosine' });
    const retrieval = new RetrievalService({
      embeddingService,
      vectorSearchService: vectorSearch,
      defaultTopK: 5,
      minScore: 0.01,
    });

    const res = await retrieval.retrieveRelevantChunks({
      userId,
      question: 'What encryption is required for production databases?',
      documentIds: [docB.toString()],
    });

    expect(res.chunks.length).toBeGreaterThan(0);
    expect(res.chunks.every((c) => c.documentId === docB.toString())).toBe(true);
    expect(res.chunks[0].pageNumber).toBe(2);
  });
});
