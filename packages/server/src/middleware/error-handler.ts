import type { Request, Response, NextFunction } from 'express';
import type { ApiError } from '../types/index.js';

export function errorHandler(
  err: Error & { status?: number; statusCode?: number },
  _req: Request,
  res: Response,
  _next: NextFunction
): void {
  const statusCode = err.status || err.statusCode || 500;

  const errorResponse: ApiError = {
    error: statusCode >= 500 ? 'Internal Server Error' : 'Request Error',
    message: statusCode >= 500
      ? 'An unexpected error occurred'
      : err.message,
    statusCode,
  };

  // Log server errors
  if (statusCode >= 500) {
    console.error('[Error]', err.message, err.stack);
  }

  if (res.headersSent) {
    return _next(err);
  }

  res.status(statusCode).json(errorResponse);
}
