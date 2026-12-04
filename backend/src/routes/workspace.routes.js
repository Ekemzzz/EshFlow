import { Router } from 'express';
import {
  deleteInvitation,
  getInvitations,
  postInvitation,
  postInvitationResend,
} from '../controllers/invitation.controller.js';
import {
  deleteMember,
  getCalendarController,
  getDashboardController,
  getMemberTasksController,
  getReportsController,
  getWorkspace,
  getWorkspaceActivityController,
  getWorkspaces,
  patchMemberRole,
  patchWorkspace,
  postOwnershipTransfer,
  postWorkspace,
} from '../controllers/workspace.controller.js';
import { requireAuth } from '../middleware/auth.js';
import { assistantRouter } from './assistant.routes.js';
import { projectRouter } from './project.routes.js';
import { invitationLimiter, workspaceCreationLimiter } from '../middleware/rate-limiters.js';
import { validateBody, validateQuery, validateUuidParam } from '../middleware/validate.js';
import { requireWorkspaceMembership, requireWorkspaceRole } from '../middleware/workspace.js';
import { asyncHandler } from '../lib/async-handler.js';
import { activityQuerySchema } from '../validation/activity.validation.js';
import { calendarQuerySchema } from '../validation/calendar.validation.js';
import { createInvitationSchema } from '../validation/invitation.validation.js';
import { reportsQuerySchema } from '../validation/reports.validation.js';
import {
  changeMemberRoleSchema,
  createWorkspaceSchema,
  transferOwnershipSchema,
  updateWorkspaceSchema,
} from '../validation/workspace.validation.js';

export const workspaceRouter = Router();

workspaceRouter.use(requireAuth);
workspaceRouter.post(
  '/',
  workspaceCreationLimiter,
  validateBody(createWorkspaceSchema),
  asyncHandler(postWorkspace),
);
workspaceRouter.get('/', asyncHandler(getWorkspaces));

workspaceRouter.use('/:workspaceId', requireWorkspaceMembership);
workspaceRouter.use('/:workspaceId/projects', projectRouter);
workspaceRouter.use('/:workspaceId/assistant', assistantRouter);
workspaceRouter.get('/:workspaceId', asyncHandler(getWorkspace));
workspaceRouter.get(
  '/:workspaceId/activity',
  validateQuery(activityQuerySchema),
  asyncHandler(getWorkspaceActivityController),
);
workspaceRouter.get('/:workspaceId/dashboard', asyncHandler(getDashboardController));
workspaceRouter.get(
  '/:workspaceId/calendar',
  validateQuery(calendarQuerySchema),
  asyncHandler(getCalendarController),
);
workspaceRouter.get(
  '/:workspaceId/reports',
  validateQuery(reportsQuerySchema),
  asyncHandler(getReportsController),
);
workspaceRouter.patch(
  '/:workspaceId',
  requireWorkspaceRole('owner', 'admin'),
  validateBody(updateWorkspaceSchema),
  asyncHandler(patchWorkspace),
);
workspaceRouter.post(
  '/:workspaceId/transfer-ownership',
  requireWorkspaceRole('owner'),
  validateBody(transferOwnershipSchema),
  asyncHandler(postOwnershipTransfer),
);

workspaceRouter.get(
  '/:workspaceId/invitations',
  requireWorkspaceRole('owner', 'admin'),
  asyncHandler(getInvitations),
);
workspaceRouter.post(
  '/:workspaceId/invitations',
  requireWorkspaceRole('owner', 'admin'),
  invitationLimiter,
  validateBody(createInvitationSchema),
  asyncHandler(postInvitation),
);
workspaceRouter.post(
  '/:workspaceId/invitations/:invitationId/resend',
  requireWorkspaceRole('owner', 'admin'),
  invitationLimiter,
  validateUuidParam('invitationId', 'INVITATION_NOT_FOUND', 'Invitation not found.'),
  asyncHandler(postInvitationResend),
);
workspaceRouter.delete(
  '/:workspaceId/invitations/:invitationId',
  requireWorkspaceRole('owner', 'admin'),
  validateUuidParam('invitationId', 'INVITATION_NOT_FOUND', 'Invitation not found.'),
  asyncHandler(deleteInvitation),
);

workspaceRouter.get(
  '/:workspaceId/members/:userId/tasks',
  validateUuidParam('userId', 'MEMBER_NOT_FOUND', 'That user is not a member of this workspace.'),
  asyncHandler(getMemberTasksController),
);
workspaceRouter.patch(
  '/:workspaceId/members/:userId',
  requireWorkspaceRole('owner', 'admin'),
  validateUuidParam('userId', 'MEMBER_NOT_FOUND', 'That user is not a member of this workspace.'),
  validateBody(changeMemberRoleSchema),
  asyncHandler(patchMemberRole),
);
workspaceRouter.delete(
  '/:workspaceId/members/:userId',
  requireWorkspaceRole('owner', 'admin'),
  validateUuidParam('userId', 'MEMBER_NOT_FOUND', 'That user is not a member of this workspace.'),
  asyncHandler(deleteMember),
);
