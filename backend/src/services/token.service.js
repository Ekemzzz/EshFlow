import { randomUUID } from 'node:crypto';
import jwt from 'jsonwebtoken';
import { prisma } from '../config/database.js';
import { env } from '../config/env.js';
import { AppError } from '../errors/app-error.js';
import { generateOpaqueToken, hashRefreshToken, hashesMatch } from '../lib/crypto.js';
import { parseDurationMs } from '../lib/duration.js';

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function createAccessToken(userId, sessionId) {
  const accessToken = jwt.sign({ type: 'access', sid: sessionId }, env.JWT_ACCESS_SECRET, {
    subject: userId,
    expiresIn: env.JWT_ACCESS_EXPIRES_IN,
    issuer: 'eshflow',
    audience: 'eshflow-api',
    algorithm: 'HS256',
  });
  const payload = jwt.decode(accessToken);
  return { accessToken, accessTokenExpiresAt: new Date(payload.exp * 1000).toISOString() };
}

export function verifyAccessToken(token) {
  try {
    const payload = jwt.verify(token, env.JWT_ACCESS_SECRET, {
      issuer: 'eshflow',
      audience: 'eshflow-api',
      algorithms: ['HS256'],
    });
    if (payload.type !== 'access' || !payload.sub || !payload.sid) {
      throw new Error('Invalid token claims');
    }
    return { userId: payload.sub, sessionId: payload.sid };
  } catch (error) {
    const expired = error.name === 'TokenExpiredError';
    throw new AppError(
      401,
      expired ? 'ACCESS_TOKEN_EXPIRED' : 'ACCESS_TOKEN_INVALID',
      expired ? 'Access token has expired.' : 'Access token is invalid.',
    );
  }
}

export function parseRefreshToken(token) {
  if (typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 2 || !uuidPattern.test(parts[0]) || parts[1].length < 32) return null;
  return { sessionId: parts[0], secret: parts[1] };
}

function createRefreshToken(sessionId) {
  const secret = generateOpaqueToken();
  const refreshToken = `${sessionId}.${secret}`;
  return { refreshToken, refreshTokenHash: hashRefreshToken(refreshToken) };
}

export async function createSession(userId, userAgent) {
  const sessionId = randomUUID();
  const { refreshToken, refreshTokenHash } = createRefreshToken(sessionId);
  await prisma.authSession.create({
    data: {
      id: sessionId,
      userId,
      refreshTokenHash,
      userAgent: userAgent?.slice(0, 500),
      expiresAt: new Date(Date.now() + parseDurationMs(env.JWT_REFRESH_EXPIRES_IN)),
    },
  });
  return { sessionId, refreshToken, ...createAccessToken(userId, sessionId) };
}

export async function rotateSession(token, userAgent) {
  const parsed = parseRefreshToken(token);
  if (!parsed) throw new AppError(401, 'REFRESH_TOKEN_INVALID', 'Refresh token is invalid.');

  const session = await prisma.authSession.findUnique({
    where: { id: parsed.sessionId },
    include: { user: true },
  });
  const suppliedHash = hashRefreshToken(token);

  if (!session || session.revokedAt || session.expiresAt <= new Date()) {
    throw new AppError(401, 'REFRESH_TOKEN_INVALID', 'Refresh token is invalid or expired.');
  }

  if (!hashesMatch(session.refreshTokenHash, suppliedHash)) {
    await prisma.authSession.update({
      where: { id: session.id },
      data: { revokedAt: new Date() },
    });
    throw new AppError(401, 'REFRESH_TOKEN_REUSED', 'Refresh token is no longer valid.');
  }

  const { refreshToken, refreshTokenHash } = createRefreshToken(session.id);
  const rotated = await prisma.authSession.updateMany({
    where: {
      id: session.id,
      refreshTokenHash: session.refreshTokenHash,
      revokedAt: null,
      expiresAt: { gt: new Date() },
    },
    data: {
      refreshTokenHash,
      expiresAt: new Date(Date.now() + parseDurationMs(env.JWT_REFRESH_EXPIRES_IN)),
      lastUsedAt: new Date(),
      userAgent: userAgent?.slice(0, 500),
    },
  });

  if (rotated.count !== 1) {
    throw new AppError(401, 'REFRESH_TOKEN_INVALID', 'Refresh token is invalid or expired.');
  }

  return { user: session.user, refreshToken, ...createAccessToken(session.userId, session.id) };
}

export async function revokeSessionByToken(token) {
  const parsed = parseRefreshToken(token);
  if (!parsed) return;

  await prisma.authSession.updateMany({
    where: {
      id: parsed.sessionId,
      refreshTokenHash: hashRefreshToken(token),
      revokedAt: null,
    },
    data: { revokedAt: new Date() },
  });
}

export async function revokeAllSessions(userId, exceptSessionId) {
  await prisma.authSession.updateMany({
    where: {
      userId,
      revokedAt: null,
      ...(exceptSessionId ? { id: { not: exceptSessionId } } : {}),
    },
    data: { revokedAt: new Date() },
  });
}
