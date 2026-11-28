import { io } from 'socket.io-client';
import { frontendEnv } from '../../config/env';
import { getAccessToken, refreshSession } from '../../lib/api-client';

let socket = null;

export function connectRealtime() {
  if (socket) return socket;
  socket = io(frontendEnv.apiOrigin, {
    // Re-evaluated on every (re)connect so refreshed tokens are picked up.
    auth: (callback) => callback({ token: getAccessToken() }),
    withCredentials: true,
  });

  socket.on('connect_error', (error) => {
    if (error.message === 'AUTHENTICATION_REQUIRED') {
      // Access tokens are short-lived; refresh and let socket.io retry.
      // A failed refresh triggers the global unauthorized handler (logout).
      refreshSession().catch(() => {});
    }
  });

  return socket;
}

export function disconnectRealtime() {
  socket?.disconnect();
  socket = null;
}

export function joinWorkspaceRoom(workspaceId) {
  socket?.emit('workspace:join', workspaceId);
}

export function leaveWorkspaceRoom(workspaceId) {
  socket?.emit('workspace:leave', workspaceId);
}
