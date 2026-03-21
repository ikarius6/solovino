import { rateLimit } from 'express-rate-limit';

/**
 * Simple rate limiter using express-rate-limit.
 * @param maxRequests Maximum requests per window
 * @param windowMs Window size in milliseconds
 */
export function rateLimiter(maxRequests = 30, windowMs = 60_000) {
  return rateLimit({
    windowMs,
    max: maxRequests,
    standardHeaders: true,
    legacyHeaders: false,
    message: {
      error: 'Too Many Requests',
      message: 'Rate limit exceeded. Try again later.',
      statusCode: 429,
    },
  });
}
