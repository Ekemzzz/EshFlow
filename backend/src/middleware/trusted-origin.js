import { env, usesSecureCookies } from '../config/env.js';
import { AppError } from '../errors/app-error.js';

const mutatingMethods = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

export function requireTrustedOrigin(request, _response, next) {
  if (!mutatingMethods.has(request.method)) return next();

  const origin = request.get('origin');
  if (origin && origin !== env.FRONTEND_URL) {
    return next(new AppError(403, 'UNTRUSTED_ORIGIN', 'Request origin is not allowed.'));
  }

  if (!origin && usesSecureCookies) {
    return next(new AppError(403, 'ORIGIN_REQUIRED', 'A trusted request origin is required.'));
  }

  return next();
}
