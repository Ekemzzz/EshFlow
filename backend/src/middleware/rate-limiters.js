import { ipKeyGenerator, rateLimit } from 'express-rate-limit';
import { env } from '../config/env.js';
import { AppError } from '../errors/app-error.js';

function createLimiter({ windowMs, limit, code, keyGenerator }) {
  return rateLimit({
    windowMs,
    limit,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    ...(keyGenerator ? { keyGenerator } : {}),
    handler: (_request, _response, next) =>
      next(new AppError(429, code, 'Too many attempts. Please try again later.')),
  });
}

// Assistant limits are per user rather than per IP: one person behind a shared
// office connection should not be throttled by their teammates' questions. The
// IP fallback goes through ipKeyGenerator so an IPv6 range cannot sidestep it.
const byAuthenticatedUser = (request) => request.auth?.userId ?? ipKeyGenerator(request.ip);

export const registrationLimiter = createLimiter({
  windowMs: 60 * 60 * 1000,
  limit: 5,
  code: 'REGISTRATION_RATE_LIMITED',
});

export const loginLimiter = createLimiter({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  code: 'LOGIN_RATE_LIMITED',
});

export const recoveryLimiter = createLimiter({
  windowMs: 15 * 60 * 1000,
  limit: 5,
  code: 'RECOVERY_RATE_LIMITED',
});

export const verificationLimiter = createLimiter({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  code: 'VERIFICATION_RATE_LIMITED',
});

export const authActionLimiter = createLimiter({
  windowMs: 15 * 60 * 1000,
  limit: 100,
  code: 'AUTH_ACTION_RATE_LIMITED',
});

export const workspaceCreationLimiter = createLimiter({
  windowMs: 60 * 60 * 1000,
  limit: 10,
  code: 'WORKSPACE_CREATION_RATE_LIMITED',
});

export const invitationLimiter = createLimiter({
  windowMs: 60 * 60 * 1000,
  limit: 20,
  code: 'INVITATION_RATE_LIMITED',
});

export const invitationActionLimiter = createLimiter({
  windowMs: 15 * 60 * 1000,
  limit: 30,
  code: 'INVITATION_ACTION_RATE_LIMITED',
});

export const assistantLimiter = createLimiter({
  windowMs: 60 * 1000,
  limit: 20,
  code: 'ASSISTANT_RATE_LIMITED',
  keyGenerator: byAuthenticatedUser,
});

export const assistantDailyLimiter = createLimiter({
  windowMs: 24 * 60 * 60 * 1000,
  limit: env.AI_MAX_REQUESTS_PER_DAY,
  code: 'ASSISTANT_DAILY_LIMITED',
  keyGenerator: byAuthenticatedUser,
});
