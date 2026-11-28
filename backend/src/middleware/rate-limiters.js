import { rateLimit } from 'express-rate-limit';
import { AppError } from '../errors/app-error.js';

function createLimiter({ windowMs, limit, code }) {
  return rateLimit({
    windowMs,
    limit,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    handler: (_request, _response, next) =>
      next(new AppError(429, code, 'Too many attempts. Please try again later.')),
  });
}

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
