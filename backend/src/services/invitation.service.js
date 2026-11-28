import { prisma } from '../config/database.js';
import { AppError } from '../errors/app-error.js';
import { generateOpaqueToken, hashToken } from '../lib/crypto.js';
import { toPublicInvitation } from '../lib/invitation-serializer.js';
import { canAssignRole } from '../lib/team-permissions.js';
import { toPublicWorkspace } from '../lib/workspace-serializer.js';
import { recordActivity } from './activity.service.js';
import { sendAuthEmail } from './email.service.js';

const invitationTtlMs = 7 * 24 * 60 * 60 * 1000;
const transactionOptions = { maxWait: 10000, timeout: 30000 };

function assertCanGrant(actorRole, role) {
  if (!canAssignRole(actorRole, role)) {
    throw new AppError(403, 'WORKSPACE_FORBIDDEN', 'You cannot grant that role.');
  }
}

async function deliverInvitation(invitation, token, workspaceName) {
  return sendAuthEmail({
    to: invitation.email,
    type: 'workspace_invitation',
    token,
    expiresAt: invitation.expiresAt,
    workspaceName,
    invitedByName: invitation.invitedBy?.fullName ?? null,
  });
}

async function findScopedInvitation(workspaceId, invitationId) {
  const invitation = await prisma.workspaceInvitation.findFirst({
    where: { id: invitationId, workspaceId },
    include: { invitedBy: true },
  });
  if (!invitation) {
    throw new AppError(404, 'INVITATION_NOT_FOUND', 'Invitation not found.');
  }
  if (invitation.acceptedAt || invitation.cancelledAt) {
    throw new AppError(409, 'INVITATION_NOT_PENDING', 'That invitation is no longer pending.');
  }
  return invitation;
}

// Loads an invitation by raw token and enforces the acceptance state machine.
// Shared by preview and accept so both endpoints reject identically.
async function loadActiveInvitation(token) {
  const invitation = await prisma.workspaceInvitation.findUnique({
    where: { tokenHash: hashToken(token) },
    include: { workspace: true, invitedBy: true },
  });
  if (!invitation) {
    throw new AppError(400, 'INVITATION_INVALID', 'This invitation link is invalid.');
  }
  if (invitation.acceptedAt) {
    throw new AppError(
      400,
      'INVITATION_ALREADY_ACCEPTED',
      'This invitation has already been accepted.',
    );
  }
  if (invitation.cancelledAt) {
    throw new AppError(400, 'INVITATION_CANCELLED', 'This invitation was cancelled.');
  }
  if (invitation.expiresAt <= new Date()) {
    throw new AppError(
      400,
      'INVITATION_EXPIRED',
      'This invitation has expired. Ask the workspace to resend it.',
    );
  }
  return invitation;
}

export async function createInvitation(workspace, actor, input) {
  assertCanGrant(actor.role, input.role);

  // Invitations work for existing accounts too; only membership is a conflict.
  const existingUser = await prisma.user.findUnique({ where: { email: input.email } });
  if (existingUser) {
    const membership = await prisma.workspaceMember.findUnique({
      where: { workspaceId_userId: { workspaceId: workspace.id, userId: existingUser.id } },
    });
    if (membership) {
      throw new AppError(
        409,
        'MEMBER_ALREADY_EXISTS',
        'That person is already a member of this workspace.',
      );
    }
  }
  const pending = await prisma.workspaceInvitation.findFirst({
    where: {
      workspaceId: workspace.id,
      email: input.email,
      acceptedAt: null,
      cancelledAt: null,
    },
  });
  if (pending) {
    throw new AppError(
      409,
      'INVITATION_ALREADY_PENDING',
      'An invitation for that email is already pending. Resend it instead.',
    );
  }

  const token = generateOpaqueToken();
  const expiresAt = new Date(Date.now() + invitationTtlMs);
  const invitation = await prisma.$transaction(async (transaction) => {
    const created = await transaction.workspaceInvitation.create({
      data: {
        workspaceId: workspace.id,
        email: input.email,
        role: input.role,
        tokenHash: hashToken(token),
        invitedById: actor.userId,
        expiresAt,
      },
      include: { invitedBy: true },
    });
    await recordActivity(transaction, {
      workspaceId: workspace.id,
      userId: actor.userId,
      action: 'invitation_created',
      metadata: { email: input.email, role: input.role },
    });
    return created;
  }, transactionOptions);

  const delivery = await deliverInvitation(invitation, token, workspace.name);
  return { invitation: toPublicInvitation(invitation), ...delivery };
}

export async function listInvitations(workspaceId) {
  const invitations = await prisma.workspaceInvitation.findMany({
    where: { workspaceId, acceptedAt: null, cancelledAt: null },
    include: { invitedBy: true },
    orderBy: { createdAt: 'desc' },
  });
  return invitations.map((invitation) => toPublicInvitation(invitation));
}

export async function resendInvitation(workspace, actor, invitationId) {
  const existing = await findScopedInvitation(workspace.id, invitationId);
  assertCanGrant(actor.role, existing.role);

  // A fresh token invalidates every previously sent link for this invitation.
  const token = generateOpaqueToken();
  const expiresAt = new Date(Date.now() + invitationTtlMs);
  const invitation = await prisma.$transaction(async (transaction) => {
    const refreshed = await transaction.workspaceInvitation.updateMany({
      where: { id: invitationId, workspaceId: workspace.id, acceptedAt: null, cancelledAt: null },
      data: { tokenHash: hashToken(token), expiresAt, invitedById: actor.userId },
    });
    if (refreshed.count !== 1) {
      throw new AppError(409, 'INVITATION_NOT_PENDING', 'That invitation is no longer pending.');
    }
    const fresh = await transaction.workspaceInvitation.findUnique({
      where: { id: invitationId },
      include: { invitedBy: true },
    });
    await recordActivity(transaction, {
      workspaceId: workspace.id,
      userId: actor.userId,
      action: 'invitation_resent',
      metadata: { email: fresh.email },
    });
    return fresh;
  }, transactionOptions);

  const delivery = await deliverInvitation(invitation, token, workspace.name);
  return { invitation: toPublicInvitation(invitation), ...delivery };
}

export async function cancelInvitation(workspace, actor, invitationId) {
  const existing = await findScopedInvitation(workspace.id, invitationId);
  assertCanGrant(actor.role, existing.role);

  await prisma.$transaction(async (transaction) => {
    const cancelled = await transaction.workspaceInvitation.updateMany({
      where: { id: invitationId, workspaceId: workspace.id, acceptedAt: null, cancelledAt: null },
      data: { cancelledAt: new Date() },
    });
    if (cancelled.count !== 1) {
      throw new AppError(409, 'INVITATION_NOT_PENDING', 'That invitation is no longer pending.');
    }
    await recordActivity(transaction, {
      workspaceId: workspace.id,
      userId: actor.userId,
      action: 'invitation_cancelled',
      metadata: { email: existing.email },
    });
  }, transactionOptions);
}

export async function previewInvitation(token) {
  const invitation = await loadActiveInvitation(token);
  return {
    invitation: {
      workspaceName: invitation.workspace.name,
      email: invitation.email,
      role: invitation.role,
      invitedByName: invitation.invitedBy.fullName,
      expiresAt: invitation.expiresAt,
    },
  };
}

export async function acceptInvitation(token, user) {
  const invitation = await loadActiveInvitation(token);
  if (invitation.email !== user.email) {
    throw new AppError(
      403,
      'INVITATION_EMAIL_MISMATCH',
      `This invitation was sent to ${invitation.email}. Log in with that email to accept it.`,
    );
  }

  const workspace = await prisma.$transaction(async (transaction) => {
    const existingMembership = await transaction.workspaceMember.findUnique({
      where: {
        workspaceId_userId: { workspaceId: invitation.workspaceId, userId: user.id },
      },
    });
    // Consume the token even for existing members so it cannot linger as pending.
    const consumed = await transaction.workspaceInvitation.updateMany({
      where: { id: invitation.id, acceptedAt: null, cancelledAt: null },
      data: { acceptedAt: new Date() },
    });
    if (consumed.count !== 1) {
      throw new AppError(
        409,
        'INVITATION_ALREADY_ACCEPTED',
        'This invitation has already been used.',
      );
    }
    if (existingMembership) {
      throw new AppError(
        409,
        'MEMBER_ALREADY_EXISTS',
        'You are already a member of this workspace.',
      );
    }
    try {
      await transaction.workspaceMember.create({
        data: { workspaceId: invitation.workspaceId, userId: user.id, role: invitation.role },
      });
    } catch (error) {
      if (error.code === 'P2002') {
        throw new AppError(
          409,
          'MEMBER_ALREADY_EXISTS',
          'You are already a member of this workspace.',
        );
      }
      throw error;
    }
    await recordActivity(transaction, {
      workspaceId: invitation.workspaceId,
      userId: user.id,
      action: 'member_joined',
      metadata: { role: invitation.role },
    });
    return invitation.workspace;
  }, transactionOptions);

  return toPublicWorkspace(workspace, invitation.role);
}
