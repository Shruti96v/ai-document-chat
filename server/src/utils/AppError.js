/**
 * Operational error class distinguished from unexpected programmer bugs.
 * Centralized errorHandler uses `isOperational` and `statusCode` to return
 * clean, safe JSON error payloads without leaking stack traces in production.
 */
export class AppError extends Error {
  constructor(message, statusCode = 500, code = 'INTERNAL_ERROR', details = undefined) {
    super(message);
    this.name = 'AppError';
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
    this.isOperational = true;
    Error.captureStackTrace(this, this.constructor);
  }
}
