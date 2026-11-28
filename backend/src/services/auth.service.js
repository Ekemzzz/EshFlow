import { prisma } from '../config/database.js';
import { AppError } from '../errors/app-error.js';
import { generateOpaqueToken, hashToken } from '../lib/crypto.js';
import { hashPassword, verifyPassword } from '../lib/password.js';
import { toPublicUser } from '../lib/user-serializer.js';
import { sendAuthEmail } from './email.service.js';
import { createSession, revokeAllSessions, rotateSession } from './token.service.js';

const verificationTtlMs = 24 * 60 * 60 * 1000;
const resetTtlMs = 30 * 60 * 1000;
const registrationMessage =
  'If this email can be registered, check your inbox for a verification link.';
const recoveryMessage = 'If an account exists for this email, a password-reset link has been sent.';
const resendMessage =
  'If an unverified account exists for this email, a new verification link has been sent.';

async function createActionToken(client, userId, type, ttlMs) {
  const token = generateOpaqueToken();
  const expiresAt = new Date(Date.now() + ttlMs);
  const now = new Date();

  await client.userToken.updateMany({
    where: { userId, type, usedAt: null },
    data: { usedAt: now },
  });
  await client.userToken.create({
    data: { userId, type, tokenHash: hashToken(token), expiresAt },
  });

  return { token, expiresAt };
}

async function sendVerification(user) {
  const action = await createActionToken(prisma, user.id, 'email_verification', verificationTtlMs);
  return sendAuthEmail({ to: user.email, type: 'email_verification', ...action });
}

export async function registerUser(input) {
  const existingUser = await prisma.user.findUnique({ where: { email: input.email } });
  if (existingUser) {
    if (!existingUser.emailVerifiedAt) {
      const delivery = await sendVerification(existingUser);
      return { message: registrationMessage, ...delivery };
    }
    return { message: registrationMessage };
  }

  const passwordHash = await hashPassword(input.password);
  let user;
  let action;

  try {
    ({ user, action } = await prisma.$transaction(async (transaction) => {
      const createdUser = await transaction.user.create({
        data: {
          email: input.email,
          fullName: input.fullName,
          passwordHash,
        },
      });
      const createdAction = await createActionToken(
        transaction,
        createdUser.id,
        'email_verification',
        verificationTtlMs,
      );
      return { user: createdUser, action: createdAction };
    }));
  } catch (error) {
    if (error.code === 'P2002') return { message: registrationMessage };
    throw error;
  }

  const delivery = await sendAuthEmail({
    to: user.email,
    type: 'email_verification',
    ...action,
  });
  return { message: registrationMessage, ...delivery };
}

export async function verifyEmail(token) {
  const storedToken = await prisma.userToken.findUnique({
    where: { tokenHash: hashToken(token) },
    include: { user: true },
  });

  if (
    !storedToken ||
    storedToken.type !== 'email_verification' ||
    storedToken.usedAt ||
    storedToken.expiresAt <= new Date() ||
    storedToken.user.emailVerifiedAt
  ) {
    throw new AppError(
      400,
      'INVALID_OR_EXPIRED_TOKEN',
      'This verification link is invalid or expired.',
    );
  }

  const now = new Date();
  await prisma.$transaction(async (transaction) => {
    const consumed = await transaction.userToken.updateMany({
      where: { id: storedToken.id, usedAt: null },
      data: { usedAt: now },
    });
    if (consumed.count !== 1) {
      throw new AppError(
        400,
        'INVALID_OR_EXPIRED_TOKEN',
        'This verification link is invalid or expired.',
      );
    }
    await transaction.user.update({
      where: { id: storedToken.userId },
      data: { emailVerifiedAt: now },
    });
    await transaction.userToken.updateMany({
      where: { userId: storedToken.userId, type: 'email_verification', usedAt: null },
      data: { usedAt: now },
    });
  });

  return { message: 'Email verified. You can now log in.' };
}

export async function resendVerification(email) {
  const user = await prisma.user.findUnique({ where: { email } });
  if (!user || user.emailVerifiedAt) return { message: resendMessage };
  const delivery = await sendVerification(user);
  return { message: resendMessage, ...delivery };
}

export async function loginUser(input, userAgent) {
  const user = await prisma.user.findUnique({ where: { email: input.email } });
  if (!user || !(await verifyPassword(user.passwordHash, input.password))) {
    throw new AppError(401, 'INVALID_CREDENTIALS', 'Email or password is incorrect.');
  }
  if (!user.emailVerifiedAt) {
    throw new AppError(403, 'EMAIL_NOT_VERIFIED', 'Verify your email address before logging in.');
  }

  const updatedUser = await prisma.user.update({
    where: { id: user.id },
    data: { lastLoginAt: new Date() },
  });
  const session = await createSession(user.id, userAgent);
  return { user: toPublicUser(updatedUser), ...session };
}

export async function refreshSession(token, userAgent) {
  const session = await rotateSession(token, userAgent);
  return { user: toPublicUser(session.user), ...session };
}

export async function requestPasswordReset(email) {
  const user = await prisma.user.findUnique({ where: { email } });
  if (!user) return { message: recoveryMessage };

  const action = await createActionToken(prisma, user.id, 'password_reset', resetTtlMs);
  const delivery = await sendAuthEmail({ to: user.email, type: 'password_reset', ...action });
  return { message: recoveryMessage, ...delivery };
}

export async function resetPassword(token, password) {
  const storedToken = await prisma.userToken.findUnique({
    where: { tokenHash: hashToken(token) },
  });

  if (
    !storedToken ||
    storedToken.type !== 'password_reset' ||
    storedToken.usedAt ||
    storedToken.expiresAt <= new Date()
  ) {
    throw new AppError(
      400,
      'INVALID_OR_EXPIRED_TOKEN',
      'This password-reset link is invalid or expired.',
    );
  }

  const passwordHash = await hashPassword(password);
  const now = new Date();
  await prisma.$transaction(async (transaction) => {
    const consumed = await transaction.userToken.updateMany({
      where: { id: storedToken.id, usedAt: null },
      data: { usedAt: now },
    });
    if (consumed.count !== 1) {
      throw new AppError(
        400,
        'INVALID_OR_EXPIRED_TOKEN',
        'This password-reset link is invalid or expired.',
      );
    }
    await transaction.user.update({
      where: { id: storedToken.userId },
      data: { passwordHash },
    });
    await transaction.authSession.updateMany({
      where: { userId: storedToken.userId, revokedAt: null },
      data: { revokedAt: now },
    });
    await transaction.userToken.updateMany({
      where: { userId: storedToken.userId, type: 'password_reset', usedAt: null },
      data: { usedAt: now },
    });
  });

  return { message: 'Password reset. Log in with your new password.' };
}

export async function changePassword(userId, sessionId, currentPassword, newPassword) {
  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user || !(await verifyPassword(user.passwordHash, currentPassword))) {
    throw new AppError(400, 'INVALID_CURRENT_PASSWORD', 'Current password is incorrect.');
  }

  const passwordHash = await hashPassword(newPassword);
  await prisma.$transaction([
    prisma.user.update({ where: { id: userId }, data: { passwordHash } }),
    prisma.authSession.updateMany({
      where: { userId, id: { not: sessionId }, revokedAt: null },
      data: { revokedAt: new Date() },
    }),
  ]);
}

export async function updateProfile(userId, input) {
  const user = await prisma.user.update({ where: { id: userId }, data: input });
  return toPublicUser(user);
}

export { revokeAllSessions };
