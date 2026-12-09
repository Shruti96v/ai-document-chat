import mongoose from 'mongoose';
import { Chunk } from '../models/Chunk.js';
import { env } from '../config/env.js';
import { cosineSimilarity } from '../utils/math.js';

function toObjectId(id) {
  return id instanceof mongoose.Types.ObjectId ? id : new mongoose.Types.ObjectId(id);
}

/**
 * VectorSearchService executes similarity search over chunk embeddings,
 * strictly pre-filtering by `userId` (and optionally `documentIds`).
 *
 * Key decision: Supports MongoDB Atlas `$vectorSearch` as the primary path and
 * an in-process cosine fallback (`cosine` / `auto`) so `docker-compose` with
 * standard MongoDB works locally out of the box without Atlas Search (`mongot`),
 * while production deployments on MongoDB Atlas get native HNSW index search.
 */
export class VectorSearchService {
  constructor({
    chunkModel = Chunk,
    mode = env.VECTOR_SEARCH_MODE,
    indexName = env.VECTOR_INDEX_NAME,
  } = {}) {
    this.chunkModel = chunkModel;
    this.mode = mode;
    this.indexName = indexName;
    this.atlasUnavailableWarned = false;
  }

  async searchAtlas({ userId, queryVector, documentIds = [], topK = 5 }) {
    const filter = { userId: toObjectId(userId) };
    if (documentIds.length > 0) {
      filter.documentId = { $in: documentIds.map(toObjectId) };
    }

    const numCandidates = Math.max(topK * 15, 50);

    const pipeline = [
      {
        $vectorSearch: {
          index: this.indexName,
          path: 'embedding',
          queryVector,
          numCandidates,
          limit: topK,
          filter,
        },
      },
      {
        $project: {
          _id: 1,
          documentId: 1,
          documentName: 1,
          pageNumber: 1,
          chunkIndex: 1,
          text: 1,
          score: { $meta: 'vectorSearchScore' },
        },
      },
    ];

    return this.chunkModel.aggregate(pipeline);
  }

  async searchCosine({ userId, queryVector, documentIds = [], topK = 5 }) {
    const query = { userId: toObjectId(userId) };
    if (documentIds.length > 0) {
      query.documentId = { $in: documentIds.map(toObjectId) };
    }

    const candidates = await this.chunkModel
      .find(query)
      .select('_id documentId documentName pageNumber chunkIndex text embedding')
      .lean();

    const scored = candidates.map((chunk) => ({
      _id: chunk._id,
      documentId: chunk.documentId,
      documentName: chunk.documentName,
      pageNumber: chunk.pageNumber,
      chunkIndex: chunk.chunkIndex,
      text: chunk.text,
      score: cosineSimilarity(queryVector, chunk.embedding),
    }));

    scored.sort((a, b) => b.score - a.score);
    return scored.slice(0, topK);
  }

  async search({ userId, queryVector, documentIds = [], topK = 5 }) {
    if (this.mode === 'cosine') {
      return this.searchCosine({ userId, queryVector, documentIds, topK });
    }

    if (this.mode === 'atlas') {
      return this.searchAtlas({ userId, queryVector, documentIds, topK });
    }

    // `auto` mode: prefer Atlas $vectorSearch; fall back on local MongoDB instances
    try {
      const results = await this.searchAtlas({ userId, queryVector, documentIds, topK });
      return results;
    } catch (err) {
      const message = String(err?.message || '');
      const isUnsupportedAtlas =
        err?.code === 40324 ||
        err?.code === 31082 ||
        message.includes('$vectorSearch') ||
        message.includes('vectorSearch') ||
        message.includes('Unrecognized pipeline stage');

      if (!isUnsupportedAtlas) {
        throw err;
      }

      if (!this.atlasUnavailableWarned) {
        this.atlasUnavailableWarned = true;
        console.warn(
          '[VectorSearch] Atlas $vectorSearch unavailable on this MongoDB host; using cosine similarity fallback.'
        );
      }

      return this.searchCosine({ userId, queryVector, documentIds, topK });
    }
  }
}

export const vectorSearchService = new VectorSearchService();
