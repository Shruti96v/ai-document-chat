/**
 * Swappable Provider Interfaces
 *
 * Key decision: Isolating third-party LLM and Embedding APIs behind thin abstract
 * interfaces lets the application switch between Gemini, Groq, Hugging Face,
 * Ollama, or local test doubles via environment variables without touching RAG,
 * retrieval, or chat business logic.
 */

export class LLMProvider {
  constructor(name) {
    this.name = name;
  }

  /**
   * Streams completion tokens to `onToken(textChunk)`.
   * @param {Object} params
   * @param {Array<{role: 'system'|'user'|'assistant', content: string}>} params.messages
   * @param {(token: string) => void} params.onToken
   * @param {AbortSignal} [params.signal]
   * @param {number} [params.temperature]
   * @returns {Promise<{content: string, model: string}>}
   */
  async streamChatCompletion(_params) {
    throw new Error(`${this.constructor.name}.streamChatCompletion() is not implemented`);
  }
}

export class EmbeddingProvider {
  constructor(name, dimensions) {
    this.name = name;
    this.dimensions = dimensions;
  }

  /**
   * Generates a single embedding vector for a query or passage.
   * @param {string} _text
   * @param {'query'|'document'} [_taskType]
   * @returns {Promise<number[]>}
   */
  async embedText(_text, _taskType = 'query') {
    throw new Error(`${this.constructor.name}.embedText() is not implemented`);
  }

  /**
   * Generates embeddings for a batch of texts (used during PDF ingestion).
   * @param {string[]} texts
   * @param {'query'|'document'} [taskType]
   * @returns {Promise<number[][]>}
   */
  async embedBatch(texts, taskType = 'document') {
    const results = [];
    for (const text of texts) {
      results.push(await this.embedText(text, taskType));
    }
    return results;
  }
}
