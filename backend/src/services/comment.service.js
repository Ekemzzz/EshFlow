import { prisma } from '../config/database.js';
import { AppError } from '../errors/app-error.js';
import { toPublicComment } from '../lib/comment-serializer.js';
import { parseMentionEmails } from '../lib/mentions.js';
import { recordActivity } from './activity.service.js';
import { safeNotify } from './notification.service.js';
import { emitToWorkspace } from './realtime.service.js';

const transactionOptions = { maxWait: 10000, timeout: 30000 };
const commentIncludes = { author: true };

export async function listComments(taskId) {
  const comments = await prisma.comment.findMany({
    where: { taskId },
    include: commentIncludes,
    orderBy: { createdAt: 'asc' },
  });
  return comments.map(toPublicComment);
}

// Task participants (assignee + creator) hear about new comments; mentioned
// workspace members get a mention notification instead. The actor is never
// notified about their own comment.
async function notifyCommentParticipants(project, task, comment, actor) {
  const recipients = new Map();
  for (const userId of [task.assigneeId, task.createdById]) {
    if (userId && userId !== actor.id) recipients.set(userId, 'comment_added');
  }

  const mentionEmails = parseMentionEmails(comment.body);
  if (mentionEmails.length > 0) {
    const members = await prisma.workspaceMember.findMany({
      where: { workspaceId: project.workspaceId, user: { email: { in: mentionEmails } } },
      include: { user: true },
    });
    for (const member of members) {
      if (member.userId !== actor.id) recipients.set(member.userId, 'mention');
    }
  }

  const metadata = {
    taskTitle: task.title,
    projectName: project.name,
    actorName: actor.fullName,
    commentPreview: comment.body.slice(0, 120),
  };
  await Promise.all(
    [...recipients].map(([userId, type]) =>
      safeNotify({
        userId,
        workspaceId: project.workspaceId,
        projectId: project.id,
        taskId: task.id,
        commentId: comment.id,
        actorId: actor.id,
        type,
        metadata,
      }),
    ),
  );
}

export async function addComment(project, task, actor, body) {
  const comment = await prisma.$transaction(async (transaction) => {
    const created = await transaction.comment.create({
      data: { taskId: task.id, authorId: actor.id, body },
      include: commentIncludes,
    });
    await recordActivity(transaction, {
      workspaceId: project.workspaceId,
      projectId: project.id,
      taskId: task.id,
      userId: actor.id,
      action: 'comment_added',
      metadata: { commentId: created.id, preview: body.slice(0, 80) },
    });
    return created;
  }, transactionOptions);

  const publicComment = toPublicComment(comment);
  emitToWorkspace(project.workspaceId, 'comment:added', {
    comment: publicComment,
    projectId: project.id,
    taskId: task.id,
  });
  await notifyCommentParticipants(project, task, comment, actor);
  return publicComment;
}

export async function editComment(project, task, comment, actor, body) {
  if (comment.authorId !== actor.id) {
    throw new AppError(403, 'COMMENT_FORBIDDEN', 'Only the author can edit a comment.');
  }
  const updated = await prisma.$transaction(async (transaction) => {
    const result = await transaction.comment.update({
      where: { id: comment.id },
      data: { body, editedAt: new Date() },
      include: commentIncludes,
    });
    await recordActivity(transaction, {
      workspaceId: project.workspaceId,
      projectId: project.id,
      taskId: task.id,
      userId: actor.id,
      action: 'comment_edited',
      metadata: { commentId: comment.id },
    });
    return result;
  }, transactionOptions);

  const publicComment = toPublicComment(updated);
  emitToWorkspace(project.workspaceId, 'comment:updated', {
    comment: publicComment,
    projectId: project.id,
    taskId: task.id,
  });
  return publicComment;
}

// Authors delete their own comments; owners and admins can moderate any.
export async function deleteComment(project, task, comment, actor, actorRole) {
  const canModerate = actorRole === 'owner' || actorRole === 'admin';
  if (comment.authorId !== actor.id && !canModerate) {
    throw new AppError(403, 'COMMENT_FORBIDDEN', 'You cannot delete this comment.');
  }
  await prisma.$transaction(async (transaction) => {
    await transaction.comment.delete({ where: { id: comment.id } });
    await recordActivity(transaction, {
      workspaceId: project.workspaceId,
      projectId: project.id,
      taskId: task.id,
      userId: actor.id,
      action: 'comment_deleted',
      metadata: { commentId: comment.id },
    });
  }, transactionOptions);

  emitToWorkspace(project.workspaceId, 'comment:deleted', {
    commentId: comment.id,
    projectId: project.id,
    taskId: task.id,
  });
}
