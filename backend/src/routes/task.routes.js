import { Router } from 'express';
import {
  deleteAttachmentController,
  getAttachmentFileController,
  getAttachments,
  postAttachment,
} from '../controllers/attachment.controller.js';
import {
  deleteCommentController,
  getComments,
  patchComment,
  postComment,
} from '../controllers/comment.controller.js';
import {
  getTask,
  getTasks,
  patchTask,
  postArchive,
  postMove,
  postRestore,
  postTask,
} from '../controllers/task.controller.js';
import {
  requireAttachment,
  requireComment,
  requireTask,
  requireTaskManage,
} from '../middleware/task.js';
import { uploadAttachment } from '../middleware/upload.js';
import { validateBody, validateQuery } from '../middleware/validate.js';
import { requireWorkspaceRole } from '../middleware/workspace.js';
import { asyncHandler } from '../lib/async-handler.js';
import { attachmentFileQuerySchema, commentBodySchema } from '../validation/comment.validation.js';
import {
  createTaskSchema,
  listTasksQuerySchema,
  moveTaskSchema,
  updateTaskSchema,
} from '../validation/task.validation.js';

// Mounted under /workspaces/:workspaceId/projects/:projectId, so membership
// and project scoping are already enforced.
export const taskRouter = Router({ mergeParams: true });

taskRouter.post(
  '/',
  requireWorkspaceRole('owner', 'admin', 'member'),
  validateBody(createTaskSchema),
  asyncHandler(postTask),
);
taskRouter.get('/', validateQuery(listTasksQuerySchema), asyncHandler(getTasks));

taskRouter.use('/:taskId', requireTask);
taskRouter.get('/:taskId', asyncHandler(getTask));
taskRouter.patch(
  '/:taskId',
  requireTaskManage,
  validateBody(updateTaskSchema),
  asyncHandler(patchTask),
);
taskRouter.post(
  '/:taskId/move',
  requireTaskManage,
  validateBody(moveTaskSchema),
  asyncHandler(postMove),
);
taskRouter.post('/:taskId/archive', requireTaskManage, asyncHandler(postArchive));
taskRouter.post('/:taskId/restore', requireTaskManage, asyncHandler(postRestore));

taskRouter.get('/:taskId/comments', asyncHandler(getComments));
taskRouter.post(
  '/:taskId/comments',
  requireWorkspaceRole('owner', 'admin', 'member'),
  validateBody(commentBodySchema),
  asyncHandler(postComment),
);
taskRouter.use('/:taskId/comments/:commentId', requireComment);
taskRouter.patch(
  '/:taskId/comments/:commentId',
  validateBody(commentBodySchema),
  asyncHandler(patchComment),
);
taskRouter.delete('/:taskId/comments/:commentId', asyncHandler(deleteCommentController));
taskRouter.get('/:taskId/attachments', asyncHandler(getAttachments));
taskRouter.post(
  '/:taskId/attachments',
  requireWorkspaceRole('owner', 'admin', 'member'),
  uploadAttachment,
  asyncHandler(postAttachment),
);
taskRouter.use('/:taskId/attachments/:attachmentId', requireAttachment);
taskRouter.get(
  '/:taskId/attachments/:attachmentId/file',
  validateQuery(attachmentFileQuerySchema),
  asyncHandler(getAttachmentFileController),
);
taskRouter.delete('/:taskId/attachments/:attachmentId', asyncHandler(deleteAttachmentController));
