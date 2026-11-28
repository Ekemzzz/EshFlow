import {
  addAttachment,
  deleteAttachment,
  getAttachmentFile,
  listAttachments,
} from '../services/attachment.service.js';

export async function getAttachments(request, response) {
  const attachments = await listAttachments(request.task.id);
  response.json({ attachments });
}

export async function postAttachment(request, response) {
  const attachment = await addAttachment(request.project, request.task, request.user, request.file);
  response.status(201).json({ attachment });
}

export async function getAttachmentFileController(request, response) {
  const { disposition } = request.validatedQuery;
  const result = await getAttachmentFile(request.attachment, disposition);
  if (result.redirectUrl) {
    return response.redirect(result.redirectUrl);
  }
  response.setHeader('Content-Type', request.attachment.mimeType);
  response.setHeader(
    'Content-Disposition',
    `${disposition}; filename="${encodeURIComponent(request.attachment.fileName)}"`,
  );
  response.setHeader('Content-Length', result.buffer.length);
  return response.send(result.buffer);
}

export async function deleteAttachmentController(request, response) {
  await deleteAttachment(
    request.project,
    request.task,
    request.attachment,
    request.user,
    request.membership.role,
  );
  response.status(204).send();
}
