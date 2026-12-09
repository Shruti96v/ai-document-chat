import { env } from './config/env.js';
import { connectDatabase, disconnectDatabase } from './config/db.js';
import { initRedis, closeRedis } from './config/redis.js';
import { createApp } from './app.js';

async function bootstrap() {
  await connectDatabase(env.MONGODB_URI);
  console.log('[MongoDB] Connected');

  await initRedis(env.REDIS_URL);

  const app = createApp();
  const server = app.listen(env.PORT, () => {
    console.log(
      `[Server] Listening on http://localhost:${env.PORT} (LLM=${env.LLM_PROVIDER}, Embeddings=${env.EMBEDDING_PROVIDER}, VectorMode=${env.VECTOR_SEARCH_MODE})`
    );
  });

  const shutdown = async (signal) => {
    console.log(`[Server] Received ${signal}, shutting down gracefully...`);
    server.close(async () => {
      await Promise.allSettled([disconnectDatabase(), closeRedis()]);
      process.exit(0);
    });
  };

  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}

bootstrap().catch((err) => {
  console.error('[Server] Fatal startup error:', err);
  process.exit(1);
});
