import { embeddingService as defaultEmbeddingService } from './embeddingService.js';
import { vectorSearchService as defaultVectorSearchService } from './vectorSearchService.js';
import { env } from '../config/env.js';

function createSnippet(text, maxLength = 240) {
  const cleaned = String(text || '').replace(/\s+/g, ' ').trim();
  if (cleaned.length <= maxLength) return cleaned;
  return `${cleaned.slice(0, maxLength - 3).trim()}...`;
}

/**
 * RetrievalService coordinates query embedding (with caching) and tenant-isolated
 * vector similarity search to return ranked, citation-ready context chunks.
 */
export class RetrievalService {
  constructor({
    embeddingService = defaultEmbeddingService,
    vectorSearchService = defaultVectorSearchService,
    defaultTopK = env.TOP_K_CHUNKS,
    minScore = 0.05,
  } = {}) {
    this.embeddingService = embeddingService;
    this.vectorSearchService = vectorSearchService;
    this.defaultTopK = defaultTopK;
    this.minScore = minScore;
  }

  async retrieveRelevantChunks({ userId, question, documentIds = [], topK }) {
    const k = topK ?? this.defaultTopK;
    const { vector: queryVector, cached: embeddingCached } =
      await this.embeddingService.embedQuery(question);

    const rawHits = await this.vectorSearchService.search({
      userId,
      queryVector,
      documentIds,
      topK: k,
    });

    const filtered = rawHits.filter((hit) => (hit.score ?? 0) >= this.minScore);

    const chunks = filtered.map((hit) => ({
      chunkId: hit._id?.toString(),
      documentId: hit.documentId?.toString(),
      documentName: hit.documentName,
      pageNumber: hit.pageNumber,
      chunkIndex: hit.chunkIndex,
      text: hit.text,
      snippet: createSnippet(hit.text),
      score: Number((hit.score ?? 0).toFixed(4)),
    }));

    return {
      chunks,
      embeddingCached,
    };
  }
}

export const retrievalService = new RetrievalService();
