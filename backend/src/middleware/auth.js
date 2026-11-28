import { prisma } from '../config/database.js';
import { AppError } from '../errors/app-error.js';
import { asyncHandler } from '../lib/async-handler.js';
import { verifyAccessToken } from '../services/token.service.js';

export const requireAuth = asyncHandler(async (request, _response, next) => {
  const authorization = request.get('authorization');
  const match = /^Bearer (.+)$/i.exec(authorization || '');
  if (!match) {
    throw new AppError(401, 'AUTHENTICATION_REQUIRED', 'Authentication is required.');
  }

  const claims = verifyAccessToken(match[1]);
  const session = await prisma.authSession.findFirst({
    where: {
      id: claims.sessionId,
      userId: claims.userId,
      revokedAt: null,
      expiresAt: { gt: new Date() },
    },
    include: { user: true },
  });

  if (!session) {
    throw new AppError(401, 'SESSION_INVALID', 'Session is invalid or has been revoked.');
  }

  request.auth = claims;
  request.user = session.user;
  next();
});
