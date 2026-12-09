import { env } from '../../config/env.js';
import { GeminiLLMProvider, GeminiEmbeddingProvider } from './geminiProvider.js';
import { GroqLLMProvider } from './groqProvider.js';
import { LocalEmbeddingProvider, HuggingFaceEmbeddingProvider } from './localEmbeddingProvider.js';
import { MockLLMProvider } from './mockLLMProvider.js';

export function createLLMProvider(config = env) {
  switch (config.LLM_PROVIDER) {
    case 'gemini':
      return new GeminiLLMProvider({
        apiKey: config.GEMINI_API_KEY,
        model: config.GEMINI_LLM_MODEL,
      });
    case 'groq':
      return new GroqLLMProvider({
        apiKey: config.GROQ_API_KEY,
        model: config.GROQ_LLM_MODEL,
      });
    case 'mock':
      return new MockLLMProvider();
    default:
      throw new Error(`Unsupported LLM_PROVIDER: ${config.LLM_PROVIDER}`);
  }
}

export function createEmbeddingProvider(config = env) {
  switch (config.EMBEDDING_PROVIDER) {
    case 'gemini':
      return new GeminiEmbeddingProvider({
        apiKey: config.GEMINI_API_KEY,
        model: config.GEMINI_EMBEDDING_MODEL,
        dimensions: config.EMBEDDING_DIMENSIONS,
      });
    case 'huggingface':
      return new HuggingFaceEmbeddingProvider({
        apiKey: config.HF_API_KEY,
        model: config.HF_EMBEDDING_MODEL,
        dimensions: config.EMBEDDING_DIMENSIONS,
      });
    case 'local':
      return new LocalEmbeddingProvider({
        dimensions: config.EMBEDDING_DIMENSIONS,
      });
    default:
      throw new Error(`Unsupported EMBEDDING_PROVIDER: ${config.EMBEDDING_PROVIDER}`);
  }
}
