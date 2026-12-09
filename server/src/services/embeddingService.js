import { createEmbeddingProvider } from './providers/providerFactory.js';
import { cacheService } from './cacheService.js';

/**
 * EmbeddingService wraps the active EmbeddingProvider and caches repeated
 * query embeddings (Redis + LRU fallback) to eliminate redundant API calls and
 * lower latency on frequently asked questions.
 */
export class EmbeddingService {
  constructor({ provider = createEmbeddingProvider(), cache = cacheService } = {}) {
    this.provider = provider;
    this.cache = cache;
  }

  async embedQuery(question) {
    const cacheKey = this.cache.buildEmbeddingKey(this.provider.name, question);
    const cached = await this.cache.getJson(cacheKey);
    if (Array.isArray(cached) && cached.length > 0) {
      return { vector: cached, cached: true };
    }

    const vector = await this.provider.embedText(question, 'query');
    await this.cache.setJson(cacheKey, vector);
    return { vector, cached: false };
  }

  async embedDocuments(texts) {
    return this.provider.embedBatch(texts, 'document');
  }
}

export const embeddingService = new EmbeddingService();
