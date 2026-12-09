import { EmbeddingProvider } from './interfaces.js';
import { AppError } from '../../utils/AppError.js';

/**
 * Deterministic, zero-dependency local embedding provider using signed feature hashing
 * over unigrams, bigrams, and character trigrams, followed by L2 normalization.
 *
 * Key decision: Having a lightweight deterministic embedding implementation
 * lets unit tests, API integration tests, CI pipelines, and the evaluation script
 * run reliably offline without paid API quotas or 500MB native model downloads.
 */
export class LocalEmbeddingProvider extends EmbeddingProvider {
  constructor({ dimensions = 384 } = {}) {
    super('local', dimensions);
  }

  _hashToken(token, seed = 0) {
    let h = 2166136261 ^ seed;
    for (let i = 0; i < token.length; i += 1) {
      h ^= token.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return h >>> 0;
  }

  async embedText(text) {
    const vector = new Array(this.dimensions).fill(0);
    const normalized = String(text || '')
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, ' ')
      .trim();

    if (!normalized) return vector;

    const words = normalized.split(/\s+/).filter((w) => w.length > 1);
    const features = [];

    for (let i = 0; i < words.length; i += 1) {
      features.push([words[i], 1.5]);
      // Simple stem approximation for plurals/suffixes to improve lexical recall
      if (words[i].length > 4) {
        features.push([words[i].slice(0, -1), 0.7]);
      }
      if (i + 1 < words.length) {
        features.push([`${words[i]}_${words[i + 1]}`, 1.2]);
      }
      // Character 4-grams help catch morphological variants
      if (words[i].length >= 4) {
        for (let j = 0; j <= words[i].length - 4; j += 1) {
          features.push([`#${words[i].slice(j, j + 4)}`, 0.35]);
        }
      }
    }

    for (const [feat, weight] of features) {
      const idx = this._hashToken(feat, 17) % this.dimensions;
      const sign = (this._hashToken(feat, 97) & 1) === 0 ? 1 : -1;
      vector[idx] += sign * weight;
    }

    let norm = 0;
    for (let i = 0; i < vector.length; i += 1) {
      norm += vector[i] * vector[i];
    }
    norm = Math.sqrt(norm);
    if (norm > 0) {
      for (let i = 0; i < vector.length; i += 1) {
        vector[i] = Number((vector[i] / norm).toFixed(6));
      }
    }

    return vector;
  }
}

/**
 * Open-source embedding provider backed by Hugging Face Inference API
 * (e.g., BAAI/bge-small-en-v1.5, 384 dimensions, free tier).
 */
export class HuggingFaceEmbeddingProvider extends EmbeddingProvider {
  constructor({ apiKey, model = 'BAAI/bge-small-en-v1.5', dimensions = 384 }) {
    super('huggingface', dimensions);
    this.apiKey = apiKey;
    this.model = model;
  }

  async embedBatch(texts) {
    if (!this.apiKey) {
      throw new AppError(
        'HF_API_KEY is not configured on the server',
        503,
        'PROVIDER_NOT_CONFIGURED'
      );
    }
    if (texts.length === 0) return [];

    const url = `https://router.huggingface.co/hf-inference/models/${this.model}/pipeline/feature-extraction`;
    const response = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${this.apiKey}`,
      },
      body: JSON.stringify({
        inputs: texts,
        options: { wait_for_model: true },
      }),
    });

    if (!response.ok) {
      const errorText = await response.text().catch(() => '');
      throw new AppError(
        `HuggingFace embedding error (${response.status}): ${errorText.slice(0, 300)}`,
        response.status === 429 ? 429 : 502,
        'EMBEDDING_PROVIDER_ERROR'
      );
    }

    const data = await response.json();
    // Mean-pool if token-level embeddings are returned, otherwise return sentence vector
    return data.map((item) => {
      if (Array.isArray(item[0])) {
        const dims = item[0].length;
        const mean = new Array(dims).fill(0);
        for (const tok of item) {
          for (let d = 0; d < dims; d += 1) mean[d] += tok[d];
        }
        return mean.map((v) => v / item.length);
      }
      return item;
    });
  }

  async embedText(text) {
    const [vec] = await this.embedBatch([text]);
    return vec;
  }
}
