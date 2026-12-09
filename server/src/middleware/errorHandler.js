import multer from 'multer';
import { AppError } from '../utils/AppError.js';
import { env } from '../config/env.js';

export function notFoundHandler(req, _res, next) {
  next(new AppError(`Route not found: ${req.method} ${req.originalUrl}`, 404, 'NOT_FOUND'));
}

/**
 * Centralized Express error handler.
 * Normalizes Mongoose, Multer, JWT, and custom AppErrors into a consistent
 * `{ error: { code, message, details } }` JSON response.
 */
export function errorHandler(err, _req, res, _next) {
  // Handle SSE streams where headers were already flushed
  if (res.headersSent) {
    res.write(`event: error\ndata: ${JSON.stringify({ message: err.message || 'Stream error' })}\n\n`);
    return res.end();
  }

  if (err instanceof multer.MulterError) {
    if (err.code === 'LIMIT_FILE_SIZE') {
      return res.status(413).json({
        error: {
          code: 'FILE_TOO_LARGE',
          message: `File exceeds maximum allowed size of ${env.MAX_FILE_SIZE_MB} MB`,
        },
      });
    }
    return res.status(400).json({
      error: {
        code: 'UPLOAD_ERROR',
        message: err.message,
      },
    });
  }

  if (err.name === 'CastError') {
    return res.status(400).json({
      error: {
        code: 'INVALID_ID',
        message: `Invalid ${err.path}: ${err.value}`,
      },
    });
  }

  if (err.code === 11000) {
    const field = Object.keys(err.keyValue || {})[0] || 'field';
    return res.status(409).json({
      error: {
        code: 'DUPLICATE_KEY',
        message: `${field} is already in use`,
      },
    });
  }

  if (err instanceof AppError || err.isOperational) {
    return res.status(err.statusCode || 500).json({
      error: {
        code: err.code || 'OPERATIONAL_ERROR',
        message: err.message,
        ...(err.details ? { details: err.details } : {}),
      },
    });
  }

  if (env.NODE_ENV !== 'test') {
    console.error('[UnhandledError]', err);
  }

  return res.status(500).json({
    error: {
      code: 'INTERNAL_ERROR',
      message: env.NODE_ENV === 'production' ? 'An unexpected error occurred' : err.message,
    },
  });
}
