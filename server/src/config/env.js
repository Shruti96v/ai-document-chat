import dotenv from 'dotenv';
import { z } from 'zod';

dotenv.config();

/**
 * Centralized, schema-validated environment configuration.
 * Failing fast on invalid config prevents silent runtime misconfigurations
 * (e.g., missing JWT secrets or malformed numeric limits).
 */
const envSchema = z.object({
  PORT: z.coerce.number().int().positive().default(5000),
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  CLIENT_URL: z.string().default('http://localhost:5173'),

  MONGODB_URI: z.string().min(1).default('mongodb://localhost:27017/ai_document_chat'),
  VECTOR_SEARCH_MODE: z.enum(['auto', 'atlas', 'cosine']).default('auto'),
  VECTOR_INDEX_NAME: z.string().min(1).default('vector_index'),

  REDIS_URL: z.string().optional().default(''),

  JWT_ACCESS_SECRET: z
    .string()
    .min(16, 'JWT_ACCESS_SECRET must be at least 16 characters')
    .default('dev-access-secret-change-in-production-12345'),
  JWT_REFRESH_SECRET: z
    .string()
    .min(16, 'JWT_REFRESH_SECRET must be at least 16 characters')
    .default('dev-refresh-secret-change-in-production-12345'),
  JWT_ACCESS_EXPIRES_IN: z.string().default('15m'),
  JWT_REFRESH_EXPIRES_IN: z.string().default('7d'),

  LLM_PROVIDER: z.enum(['gemini', 'groq', 'mock']).default('gemini'),
  EMBEDDING_PROVIDER: z.enum(['gemini', 'huggingface', 'local']).default('gemini'),

  GEMINI_API_KEY: z.string().optional().default(''),
  GEMINI_LLM_MODEL: z.string().default('gemini-3.5-flash-lite'),
  GEMINI_EMBEDDING_MODEL: z.string().default('gemini-embedding-001'),
  EMBEDDING_DIMENSIONS: z.coerce.number().int().positive().default(768),

  GROQ_API_KEY: z.string().optional().default(''),
  GROQ_LLM_MODEL: z.string().default('llama-3.3-70b-versatile'),

  HF_API_KEY: z.string().optional().default(''),
  HF_EMBEDDING_MODEL: z.string().default('BAAI/bge-small-en-v1.5'),

  MAX_FILE_SIZE_MB: z.coerce.number().positive().default(10),
  CHUNK_TARGET_TOKENS: z.coerce.number().int().min(100).max(2000).default(650),
  CHUNK_OVERLAP_TOKENS: z.coerce.number().int().min(0).max(500).default(100),
  TOP_K_CHUNKS: z.coerce.number().int().min(1).max(20).default(5),

  RATE_LIMIT_WINDOW_MS: z.coerce.number().int().positive().default(60000),
  RATE_LIMIT_MAX_REQUESTS: z.coerce.number().int().positive().default(60),
  DAILY_QUESTION_LIMIT: z.coerce.number().int().positive().default(50),
  EMBEDDING_CACHE_TTL_SECONDS: z.coerce.number().int().positive().default(86400),
});

export function loadEnv(overrides = {}) {
  const parsed = envSchema.safeParse({ ...process.env, ...overrides });
  if (!parsed.success) {
    const details = parsed.error.issues
      .map((issue) => `${issue.path.join('.')}: ${issue.message}`)
      .join('; ');
    throw new Error(`Invalid environment configuration: ${details}`);
  }
  return parsed.data;
}

export const env = loadEnv();
