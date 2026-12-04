import { Router } from 'express';
import { getAssistantStatus, postAssistantMessage } from '../controllers/assistant.controller.js';
import { asyncHandler } from '../lib/async-handler.js';
import { assistantDailyLimiter, assistantLimiter } from '../middleware/rate-limiters.js';
import { validateBody } from '../middleware/validate.js';
import { assistantMessageSchema } from '../validation/assistant.validation.js';

// Mounted under /workspaces/:workspaceId, so requireWorkspaceMembership has
// already resolved the workspace through the caller's membership row. The
// assistant therefore has no route that takes a workspace from anybody but the
// URL, and a non-member never reaches it at all.
export const assistantRouter = Router({ mergeParams: true });

assistantRouter.get('/status', asyncHandler(getAssistantStatus));

assistantRouter.post(
  '/messages',
  assistantLimiter,
  assistantDailyLimiter,
  validateBody(assistantMessageSchema),
  asyncHandler(postAssistantMessage),
);
