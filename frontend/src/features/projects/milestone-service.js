import { apiRequest } from '../../lib/api-client';

export function listMilestones(workspaceId, projectId) {
  return apiRequest(`/workspaces/${workspaceId}/projects/${projectId}/milestones`);
}

export function createMilestone(workspaceId, projectId, data) {
  return apiRequest(`/workspaces/${workspaceId}/projects/${projectId}/milestones`, {
    method: 'POST',
    body: data,
  });
}

export function updateMilestone(workspaceId, projectId, milestoneId, data) {
  return apiRequest(`/workspaces/${workspaceId}/projects/${projectId}/milestones/${milestoneId}`, {
    method: 'PATCH',
    body: data,
  });
}

export function deleteMilestone(workspaceId, projectId, milestoneId) {
  return apiRequest(`/workspaces/${workspaceId}/projects/${projectId}/milestones/${milestoneId}`, {
    method: 'DELETE',
  });
}
