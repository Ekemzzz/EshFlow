import { apiRequest } from '../../lib/api-client';

// Preview is public so invitees can see the workspace before logging in.
export function previewInvitation(token) {
  return apiRequest('/invitations/preview', {
    method: 'POST',
    body: { token },
    skipAuthRefresh: true,
  });
}

export function acceptInvitation(token) {
  return apiRequest('/invitations/accept', { method: 'POST', body: { token } });
}
