import { apiRequest } from '../../lib/api-client';

export function listWorkspaces() {
  return apiRequest('/workspaces');
}

export function createWorkspace(data) {
  return apiRequest('/workspaces', { method: 'POST', body: data });
}

export function getWorkspace(workspaceId) {
  return apiRequest(`/workspaces/${workspaceId}`);
}

export function updateWorkspace(workspaceId, data) {
  return apiRequest(`/workspaces/${workspaceId}`, { method: 'PATCH', body: data });
}

export function transferOwnership(workspaceId, userId) {
  return apiRequest(`/workspaces/${workspaceId}/transfer-ownership`, {
    method: 'POST',
    body: { userId },
  });
}

export function listInvitations(workspaceId) {
  return apiRequest(`/workspaces/${workspaceId}/invitations`);
}

export function createInvitation(workspaceId, data) {
  return apiRequest(`/workspaces/${workspaceId}/invitations`, { method: 'POST', body: data });
}

export function resendInvitation(workspaceId, invitationId) {
  return apiRequest(`/workspaces/${workspaceId}/invitations/${invitationId}/resend`, {
    method: 'POST',
  });
}

export function cancelInvitation(workspaceId, invitationId) {
  return apiRequest(`/workspaces/${workspaceId}/invitations/${invitationId}`, {
    method: 'DELETE',
  });
}

export function changeMemberRole(workspaceId, userId, role) {
  return apiRequest(`/workspaces/${workspaceId}/members/${userId}`, {
    method: 'PATCH',
    body: { role },
  });
}

export function removeMember(workspaceId, userId) {
  return apiRequest(`/workspaces/${workspaceId}/members/${userId}`, { method: 'DELETE' });
}

export function getMemberTasks(workspaceId, userId) {
  return apiRequest(`/workspaces/${workspaceId}/members/${userId}/tasks`);
}

export function getWorkspaceActivity(workspaceId) {
  return apiRequest(`/workspaces/${workspaceId}/activity`);
}

export function getDashboard(workspaceId) {
  return apiRequest(`/workspaces/${workspaceId}/dashboard`);
}

export function getCalendar(workspaceId, { from, to, projectId, assigneeId, includeCompleted }) {
  const params = new URLSearchParams({ from, to });
  if (projectId) params.set('projectId', projectId);
  if (assigneeId) params.set('assigneeId', assigneeId);
  if (includeCompleted) params.set('includeCompleted', 'true');
  return apiRequest(`/workspaces/${workspaceId}/calendar?${params.toString()}`);
}

export function getReports(workspaceId, { from, to, projectId } = {}) {
  const params = new URLSearchParams();
  if (from) params.set('from', from);
  if (to) params.set('to', to);
  if (projectId) params.set('projectId', projectId);
  const query = params.toString();
  return apiRequest(`/workspaces/${workspaceId}/reports${query ? `?${query}` : ''}`);
}
