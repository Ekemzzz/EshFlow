import { Router } from 'express';
import { patchNotificationPreferences } from '../controllers/notification.controller.js';
import { getProfile, patchProfile, postPasswordChange } from '../controllers/user.controller.js';
import { requireAuth } from '../middleware/auth.js';
import { recoveryLimiter } from '../middleware/rate-limiters.js';
import { validateBody } from '../middleware/validate.js';
import { asyncHandler } from '../lib/async-handler.js';
import { changePasswordSchema, updateProfileSchema } from '../validation/auth.validation.js';
import { notificationPreferencesSchema } from '../validation/notification.validation.js';

export const userRouter = Router();

userRouter.use(requireAuth);
userRouter.get('/', asyncHandler(getProfile));
userRouter.patch('/', validateBody(updateProfileSchema), asyncHandler(patchProfile));
userRouter.patch(
  '/notification-preferences',
  validateBody(notificationPreferencesSchema),
  asyncHandler(patchNotificationPreferences),
);
userRouter.post(
  '/password',
  recoveryLimiter,
  validateBody(changePasswordSchema),
  asyncHandler(postPasswordChange),
);
