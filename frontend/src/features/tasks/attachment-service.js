import { apiRawRequest, apiRequest } from '../../lib/api-client';

function basePath(workspaceId, projectId, taskId) {
  return `/workspaces/${workspaceId}/projects/${projectId}/tasks/${taskId}/attachments`;
}

export function listAttachments(workspaceId, projectId, taskId) {
  return apiRequest(basePath(workspaceId, projectId, taskId));
}

export async function uploadAttachment(workspaceId, projectId, taskId, file) {
  const form = new FormData();
  form.append('file', file);
  const response = await apiRawRequest(basePath(workspaceId, projectId, taskId), {
    method: 'POST',
    body: form,
  });
  return response.json();
}

// Files stream through the authenticated API (local provider) or redirect to
// a signed URL (Cloudinary); either way fetch follows it with the same token.
export async function fetchAttachmentBlob(
  workspaceId,
  projectId,
  taskId,
  attachmentId,
  disposition,
) {
  const response = await apiRawRequest(
    `${basePath(workspaceId, projectId, taskId)}/${attachmentId}/file?disposition=${disposition}`,
  );
  return response.blob();
}

export function deleteAttachment(workspaceId, projectId, taskId, attachmentId) {
  return apiRequest(`${basePath(workspaceId, projectId, taskId)}/${attachmentId}`, {
    method: 'DELETE',
  });
}
