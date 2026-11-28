import { env } from '../config/env.js';
import { AppError } from '../errors/app-error.js';

export function notFoundHandler(request, _response, next) {
  next(new AppError(404, 'ROUTE_NOT_FOUND', `Cannot ${request.method} ${request.originalUrl}`));
}

export function errorHandler(error, request, response, _next) {
  let normalizedError = error;

  if (error instanceof SyntaxError && 'body' in error) {
    normalizedError = new AppError(400, 'INVALID_JSON', 'Request body contains invalid JSON.');
  }

  const statusCode = normalizedError.statusCode || 500;
  const isOperational = normalizedError.isOperational === true;
  const code = isOperational ? normalizedError.code : 'INTERNAL_SERVER_ERROR';
  const message =
    isOperational || env.NODE_ENV !== 'production'
      ? normalizedError.message
      : 'An unexpected error occurred.';

  request.log.error(
    {
      err: error,
      statusCode,
      code,
    },
    'Request failed',
  );

  response.status(statusCode).json({
    error: {
      code,
      message,
      ...(isOperational && normalizedError.details ? { details: normalizedError.details } : {}),
      requestId: request.id,
    },
  });
}
