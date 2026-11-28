import { apiRequest } from '../../lib/api-client';

function basePath(workspaceId, projectId) {
  return `/workspaces/${workspaceId}/projects/${projectId}/tasks`;
}

export function listTasks(workspaceId, projectId, query = {}) {
  const params = new URLSearchParams();
  Object.entries(query).forEach(([key, value]) => {
    if (value !== '' && value !== null && value !== undefined) params.set(key, value);
  });
  const suffix = params.toString();
  return apiRequest(`${basePath(workspaceId, projectId)}${suffix ? `?${suffix}` : ''}`);
}

export function createTask(workspaceId, projectId, data) {
  return apiRequest(basePath(workspaceId, projectId), { method: 'POST', body: data });
}

export function getTask(workspaceId, projectId, taskId) {
  return apiRequest(`${basePath(workspaceId, projectId)}/${taskId}`);
}

export function updateTask(workspaceId, projectId, taskId, data) {
  return apiRequest(`${basePath(workspaceId, projectId)}/${taskId}`, {
    method: 'PATCH',
    body: data,
  });
}

export function moveTask(workspaceId, projectId, taskId, data) {
  return apiRequest(`${basePath(workspaceId, projectId)}/${taskId}/move`, {
    method: 'POST',
    body: data,
  });
}

export function archiveTask(workspaceId, projectId, taskId) {
  return apiRequest(`${basePath(workspaceId, projectId)}/${taskId}/archive`, { method: 'POST' });
}

export function restoreTask(workspaceId, projectId, taskId) {
  return apiRequest(`${basePath(workspaceId, projectId)}/${taskId}/restore`, { method: 'POST' });
}
