import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import { env } from './config/env.js';
import apiRoutes from './routes/index.js';
import { notFoundHandler, errorHandler } from './middleware/errorHandler.js';

/**
 * Express app factory.
 * Keeping `createApp()` decoupled from `app.listen()` and DB connection logic
 * allows Supertest API suites to test the full middleware and routing pipeline
 * without binding network ports.
 */
export function createApp() {
  const app = express();
  // Trust the first reverse proxy (Render, Railway, Nginx) so express-rate-limit reads client IP accurately
  app.set('trust proxy', 1);

  app.use(helmet());
  app.use(
    cors({
      origin: env.CLIENT_URL.split(',').map((o) => o.trim()),
      credentials: true,
      exposedHeaders: ['X-DailyQuota-Limit', 'X-DailyQuota-Remaining', 'X-DailyQuota-Reset'],
    })
  );
  app.use(express.json({ limit: '1mb' }));
  app.use(cookieParser());

  app.use('/api', apiRoutes);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
