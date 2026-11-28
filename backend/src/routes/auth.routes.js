import { Router } from 'express';
import {
  currentUser,
  forgotPassword,
  login,
  logout,
  logoutAll,
  refresh,
  register,
  resend,
  reset,
  verify,
} from '../controllers/auth.controller.js';
import { requireAuth } from '../middleware/auth.js';
import {
  authActionLimiter,
  loginLimiter,
  recoveryLimiter,
  registrationLimiter,
  verificationLimiter,
} from '../middleware/rate-limiters.js';
import { validateBody } from '../middleware/validate.js';
import { asyncHandler } from '../lib/async-handler.js';
import {
  emailSchema,
  loginSchema,
  registerSchema,
  resetPasswordSchema,
  verifyEmailSchema,
} from '../validation/auth.validation.js';

export const authRouter = Router();

authRouter.post(
  '/register',
  registrationLimiter,
  validateBody(registerSchema),
  asyncHandler(register),
);
authRouter.post('/login', loginLimiter, validateBody(loginSchema), asyncHandler(login));
authRouter.post('/refresh', authActionLimiter, asyncHandler(refresh));
authRouter.post('/logout', authActionLimiter, asyncHandler(logout));
authRouter.post('/logout-all', requireAuth, asyncHandler(logoutAll));
authRouter.get('/me', requireAuth, asyncHandler(currentUser));
authRouter.post(
  '/verify-email',
  verificationLimiter,
  validateBody(verifyEmailSchema),
  asyncHandler(verify),
);
authRouter.post(
  '/resend-verification',
  verificationLimiter,
  validateBody(emailSchema),
  asyncHandler(resend),
);
authRouter.post(
  '/forgot-password',
  recoveryLimiter,
  validateBody(emailSchema),
  asyncHandler(forgotPassword),
);
authRouter.post(
  '/reset-password',
  recoveryLimiter,
  validateBody(resetPasswordSchema),
  asyncHandler(reset),
);
