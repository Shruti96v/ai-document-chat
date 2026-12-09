import { AppError } from '../utils/AppError.js';

/**
 * Zod request validation middleware.
 * Validates `body`, `query`, and `params` together and replaces `req.body`
 * with the parsed/sanitized object so downstream controllers never read
 * unvalidated or unexpected fields.
 */
export function validate(schema) {
  return (req, _res, next) => {
    const result = schema.safeParse({
      body: req.body,
      query: req.query,
      params: req.params,
    });

    if (!result.success) {
      const details = result.error.issues.map((issue) => ({
        path: issue.path.filter((p) => p !== 'body' && p !== 'params' && p !== 'query').join('.'),
        message: issue.message,
      }));
      return next(new AppError('Validation failed', 400, 'VALIDATION_ERROR', details));
    }

    if (result.data.body !== undefined) req.body = result.data.body;
    if (result.data.params !== undefined) req.params = result.data.params;
    if (result.data.query !== undefined) req.query = result.data.query;

    return next();
  };
}
