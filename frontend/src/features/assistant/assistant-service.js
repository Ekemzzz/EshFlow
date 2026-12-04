import { apiRequest } from '../../lib/api-client';

function basePath(workspaceId) {
  return `/workspaces/${workspaceId}/assistant`;
}

export function getAssistantStatus(workspaceId) {
  return apiRequest(`${basePath(workspaceId)}/status`);
}

export function postAssistantMessage(workspaceId, { message, history }) {
  return apiRequest(`${basePath(workspaceId)}/messages`, {
    method: 'POST',
    body: { message, history },
  });
}
