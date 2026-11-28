import { z } from 'zod';
import { AppError } from '../errors/app-error.js';

// Malformed uuid params resolve to 404 so foreign or guessed ids never leak
// existence, matching the workspace/task scoping invariant.
export function validateUuidParam(name, code, message) {
  return (request, _response, next) => {
    const result = z.string().uuid().safeParse(request.params[name]);
    if (!result.success) {
      return next(new AppError(404, code, message));
    }
    return next();
  };
}

export function validateBody(schema) {
  return (request, _response, next) => {
    const result = schema.safeParse(request.body);
    if (!result.success) {
      return next(
        new AppError(400, 'VALIDATION_ERROR', 'Please correct the highlighted fields.', {
          fieldErrors: result.error.flatten().fieldErrors,
        }),
      );
    }

    request.body = result.data;
    return next();
  };
}

export function validateQuery(schema) {
  return (request, _response, next) => {
    const result = schema.safeParse(request.query);
    if (!result.success) {
      return next(
        new AppError(400, 'VALIDATION_ERROR', 'Please correct the highlighted fields.', {
          fieldErrors: result.error.flatten().fieldErrors,
        }),
      );
    }

    request.validatedQuery = result.data;
    return next();
  };
}
