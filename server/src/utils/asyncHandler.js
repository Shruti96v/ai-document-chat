/**
 * Wraps async Express route handlers so rejected promises automatically forward
 * to the centralized error middleware instead of crashing or hanging requests.
 */
export function asyncHandler(fn) {
  return function wrappedHandler(req, res, next) {
    Promise.resolve(fn(req, res, next)).catch(next);
  };
}
