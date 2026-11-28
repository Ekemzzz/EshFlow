import { Server } from 'socket.io';
import { prisma } from '../config/database.js';
import { env } from '../config/env.js';
import { logger } from '../config/logger.js';
import { verifyAccessToken } from './token.service.js';

let io = null;

export function initRealtime(httpServer) {
  io = new Server(httpServer, {
    cors: { origin: env.FRONTEND_URL, credentials: true },
  });

  io.use(async (socket, next) => {
    try {
      const token = socket.handshake.auth?.token;
      if (typeof token !== 'string' || !token) throw new Error('Missing token');
      const claims = verifyAccessToken(token);
      const session = await prisma.authSession.findFirst({
        where: {
          id: claims.sessionId,
          userId: claims.userId,
          revokedAt: null,
          expiresAt: { gt: new Date() },
        },
      });
      if (!session) throw new Error('Invalid session');
      socket.data.userId = claims.userId;
      return next();
    } catch {
      return next(new Error('AUTHENTICATION_REQUIRED'));
    }
  });

  io.on('connection', (socket) => {
    socket.join(`user:${socket.data.userId}`);

    // Room membership is re-checked against the database on every join, so a
    // removed member cannot subscribe to a workspace's events.
    socket.on('workspace:join', async (workspaceId) => {
      if (typeof workspaceId !== 'string') return;
      try {
        const membership = await prisma.workspaceMember.findUnique({
          where: { workspaceId_userId: { workspaceId, userId: socket.data.userId } },
        });
        if (membership) socket.join(`workspace:${workspaceId}`);
      } catch (error) {
        logger.warn({ err: error }, 'Socket workspace join failed');
      }
    });

    socket.on('workspace:leave', (workspaceId) => {
      if (typeof workspaceId === 'string') socket.leave(`workspace:${workspaceId}`);
    });
  });

  return io;
}

export function emitToWorkspace(workspaceId, event, payload) {
  io?.to(`workspace:${workspaceId}`).emit(event, payload);
}

export function emitToUser(userId, event, payload) {
  io?.to(`user:${userId}`).emit(event, payload);
}

export function closeRealtime() {
  io?.close();
  io = null;
}
