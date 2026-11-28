import { prisma } from '../config/database.js';
import { logger } from '../config/logger.js';
import { AppError } from '../errors/app-error.js';
import { toPublicAttachment } from '../lib/attachment-serializer.js';
import {
  buildFileUrl,
  deleteStoredFile,
  readStoredFile,
  storeFile,
  validateUpload,
} from '../lib/storage.js';
import { recordActivity } from './activity.service.js';
import { emitToWorkspace } from './realtime.service.js';

const transactionOptions = { maxWait: 10000, timeout: 30000 };
const attachmentIncludes = { uploadedBy: true };

export async function listAttachments(taskId) {
  const attachments = await prisma.attachment.findMany({
    where: { taskId },
    include: attachmentIncludes,
    orderBy: { createdAt: 'asc' },
  });
  return attachments.map(toPublicAttachment);
}

export async function addAttachment(project, task, actor, file) {
  const { fileName } = validateUpload(file);
  const stored = await storeFile(file.buffer, fileName);

  const attachment = await prisma.$transaction(async (transaction) => {
    const created = await transaction.attachment.create({
      data: {
        taskId: task.id,
        uploadedById: actor.id,
        fileName,
        mimeType: file.mimetype,
        sizeBytes: file.size,
        provider: stored.provider,
        storageKey: stored.storageKey,
      },
      include: attachmentIncludes,
    });
    await recordActivity(transaction, {
      workspaceId: project.workspaceId,
      projectId: project.id,
      taskId: task.id,
      userId: actor.id,
      action: 'attachment_added',
      metadata: { attachmentId: created.id, fileName, sizeBytes: file.size },
    });
    return created;
  }, transactionOptions);

  const publicAttachment = toPublicAttachment(attachment);
  emitToWorkspace(project.workspaceId, 'attachment:added', {
    attachment: publicAttachment,
    projectId: project.id,
    taskId: task.id,
  });
  return publicAttachment;
}

// Access is already workspace-scoped by the route middleware; local files
// stream through the API, Cloudinary files redirect to a signed URL.
export async function getAttachmentFile(attachment, disposition) {
  if (attachment.provider === 'cloudinary') {
    return { redirectUrl: buildFileUrl(attachment.storageKey, disposition) };
  }
  const buffer = await readStoredFile(attachment.storageKey);
  return { buffer };
}

// Uploaders remove their own files; owners and admins can moderate any.
export async function deleteAttachment(project, task, attachment, actor, actorRole) {
  const canModerate = actorRole === 'owner' || actorRole === 'admin';
  if (attachment.uploadedById !== actor.id && !canModerate) {
    throw new AppError(403, 'ATTACHMENT_FORBIDDEN', 'You cannot delete this attachment.');
  }

  await prisma.$transaction(async (transaction) => {
    await transaction.attachment.delete({ where: { id: attachment.id } });
    await recordActivity(transaction, {
      workspaceId: project.workspaceId,
      projectId: project.id,
      taskId: task.id,
      userId: actor.id,
      action: 'attachment_removed',
      metadata: { attachmentId: attachment.id, fileName: attachment.fileName },
    });
  }, transactionOptions);

  // Storage cleanup is best-effort; the metadata row is already gone.
  await deleteStoredFile(attachment.provider, attachment.storageKey).catch((error) => {
    logger.error({ err: error, attachmentId: attachment.id }, 'Stored file cleanup failed');
  });

  emitToWorkspace(project.workspaceId, 'attachment:deleted', {
    attachmentId: attachment.id,
    projectId: project.id,
    taskId: task.id,
  });
}
