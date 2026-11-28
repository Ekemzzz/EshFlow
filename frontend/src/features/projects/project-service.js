import { apiRequest } from '../../lib/api-client';

export function listProjects(workspaceId, { status = 'active', search = '' } = {}) {
  const params = new URLSearchParams({ status });
  if (search) params.set('search', search);
  return apiRequest(`/workspaces/${workspaceId}/projects?${params.toString()}`);
}

export function createProject(workspaceId, data) {
  return apiRequest(`/workspaces/${workspaceId}/projects`, { method: 'POST', body: data });
}

export function getProject(workspaceId, projectId) {
  return apiRequest(`/workspaces/${workspaceId}/projects/${projectId}`);
}

export function updateProject(workspaceId, projectId, data) {
  return apiRequest(`/workspaces/${workspaceId}/projects/${projectId}`, {
    method: 'PATCH',
    body: data,
  });
}

export function archiveProject(workspaceId, projectId) {
  return apiRequest(`/workspaces/${workspaceId}/projects/${projectId}/archive`, { method: 'POST' });
}

export function restoreProject(workspaceId, projectId) {
  return apiRequest(`/workspaces/${workspaceId}/projects/${projectId}/restore`, { method: 'POST' });
}
