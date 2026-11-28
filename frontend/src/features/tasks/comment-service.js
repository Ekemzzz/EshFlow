import { apiRequest } from '../../lib/api-client';

function basePath(workspaceId, projectId, taskId) {
  return `/workspaces/${workspaceId}/projects/${projectId}/tasks/${taskId}/comments`;
}

export function listComments(workspaceId, projectId, taskId) {
  return apiRequest(basePath(workspaceId, projectId, taskId));
}

export function addComment(workspaceId, projectId, taskId, body) {
  return apiRequest(basePath(workspaceId, projectId, taskId), { method: 'POST', body: { body } });
}

export function editComment(workspaceId, projectId, taskId, commentId, body) {
  return apiRequest(`${basePath(workspaceId, projectId, taskId)}/${commentId}`, {
    method: 'PATCH',
    body: { body },
  });
}

export function deleteComment(workspaceId, projectId, taskId, commentId) {
  return apiRequest(`${basePath(workspaceId, projectId, taskId)}/${commentId}`, {
    method: 'DELETE',
  });
}
