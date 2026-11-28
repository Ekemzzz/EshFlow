import { z } from 'zod';
import { prisma } from '../config/database.js';
import { AppError } from '../errors/app-error.js';
import { asyncHandler } from '../lib/async-handler.js';
import { canManageTask } from '../lib/task-permissions.js';

const taskIdSchema = z.string().uuid();

// Tasks are always loaded inside the caller's project, so a task id from
// another project or workspace resolves to 404 instead of leaking data.
export const requireTask = asyncHandler(async (request, _response, next) => {
  const parsed = taskIdSchema.safeParse(request.params.taskId);
  if (!parsed.success) {
    throw new AppError(404, 'TASK_NOT_FOUND', 'Task not found.');
  }

  const task = await prisma.task.findFirst({
    where: { id: parsed.data, projectId: request.project.id },
  });
  if (!task) {
    throw new AppError(404, 'TASK_NOT_FOUND', 'Task not found.');
  }

  request.task = task;
  next();
});

export const requireTaskManage = (request, _response, next) => {
  if (!canManageTask(request.membership.role, request.auth.userId, request.task)) {
    return next(
      new AppError(403, 'TASK_FORBIDDEN', 'You do not have permission to manage this task.'),
    );
  }
  return next();
};

// Comments and attachments are always loaded inside the caller's task, so
// ids from another task, project, or workspace resolve to 404.
export const requireComment = asyncHandler(async (request, _response, next) => {
  const parsed = taskIdSchema.safeParse(request.params.commentId);
  if (!parsed.success) {
    throw new AppError(404, 'COMMENT_NOT_FOUND', 'Comment not found.');
  }
  const comment = await prisma.comment.findFirst({
    where: { id: parsed.data, taskId: request.task.id },
  });
  if (!comment) {
    throw new AppError(404, 'COMMENT_NOT_FOUND', 'Comment not found.');
  }
  request.comment = comment;
  next();
});

export const requireAttachment = asyncHandler(async (request, _response, next) => {
  const parsed = taskIdSchema.safeParse(request.params.attachmentId);
  if (!parsed.success) {
    throw new AppError(404, 'ATTACHMENT_NOT_FOUND', 'Attachment not found.');
  }
  const attachment = await prisma.attachment.findFirst({
    where: { id: parsed.data, taskId: request.task.id },
  });
  if (!attachment) {
    throw new AppError(404, 'ATTACHMENT_NOT_FOUND', 'Attachment not found.');
  }
  request.attachment = attachment;
  next();
});
