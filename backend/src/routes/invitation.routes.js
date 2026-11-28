import { Router } from 'express';
import {
  postInvitationAccept,
  postInvitationPreview,
} from '../controllers/invitation.controller.js';
import { asyncHandler } from '../lib/async-handler.js';
import { requireAuth } from '../middleware/auth.js';
import { invitationActionLimiter } from '../middleware/rate-limiters.js';
import { validateBody } from '../middleware/validate.js';
import { invitationTokenSchema } from '../validation/invitation.validation.js';

export const invitationRouter = Router();

// Preview is public so invitees can see the workspace before logging in;
// acceptance always requires an authenticated, email-matching account.
invitationRouter.post(
  '/preview',
  invitationActionLimiter,
  validateBody(invitationTokenSchema),
  asyncHandler(postInvitationPreview),
);
invitationRouter.post(
  '/accept',
  requireAuth,
  invitationActionLimiter,
  validateBody(invitationTokenSchema),
  asyncHandler(postInvitationAccept),
);
