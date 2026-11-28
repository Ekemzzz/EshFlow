import { randomBytes } from 'node:crypto';
import { prisma } from '../config/database.js';
import { AppError } from '../errors/app-error.js';
import { toPublicActivity } from '../lib/project-serializer.js';
import { slugify } from '../lib/slug.js';
import { canAssignRole, canManageMember } from '../lib/team-permissions.js';
import { toPublicMember, toPublicWorkspace } from '../lib/workspace-serializer.js';
import { recordActivity } from './activity.service.js';

const transactionOptions = { maxWait: 10000, timeout: 30000 };

async function findAvailableSlug(client, baseSlug) {
  let candidate = baseSlug;
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const existing = await client.workspace.findUnique({ where: { slug: candidate } });
    if (!existing) return candidate;
    candidate = `${baseSlug.slice(0, 90)}-${attempt + 2}`;
  }
  return `${baseSlug.slice(0, 80)}-${randomBytes(4).toString('hex')}`;
}

export async function createWorkspace(userId, input) {
  const baseSlug = input.slug || slugify(input.name) || 'workspace';

  try {
    const workspace = await prisma.$transaction(
      async (transaction) => {
        const slug = await findAvailableSlug(transaction, baseSlug);
        const created = await transaction.workspace.create({
          data: { name: input.name, slug },
        });
        await transaction.workspaceMember.create({
          data: { workspaceId: created.id, userId, role: 'owner' },
        });
        return created;
      },
      { maxWait: 10000, timeout: 30000 },
    );
    return toPublicWorkspace(workspace, 'owner');
  } catch (error) {
    if (error.code === 'P2002') {
      throw new AppError(409, 'WORKSPACE_SLUG_TAKEN', 'That workspace slug is already taken.');
    }
    throw error;
  }
}

export async function listWorkspaces(userId) {
  const memberships = await prisma.workspaceMember.findMany({
    where: { userId },
    include: { workspace: true },
    orderBy: { createdAt: 'asc' },
  });
  return memberships.map((membership) => toPublicWorkspace(membership.workspace, membership.role));
}

export async function getWorkspaceDetails(workspaceId) {
  const workspace = await prisma.workspace.findUnique({
    where: { id: workspaceId },
    include: {
      members: {
        include: { user: true },
        orderBy: { createdAt: 'asc' },
      },
    },
  });
  if (!workspace) {
    throw new AppError(404, 'WORKSPACE_NOT_FOUND', 'Workspace not found.');
  }

  // Per-member workload: active tasks and how many of them are done.
  const taskScope = { project: { workspaceId }, archivedAt: null, assigneeId: { not: null } };
  const [activeCounts, doneCounts] = await Promise.all([
    prisma.task.groupBy({ by: ['assigneeId'], where: taskScope, _count: { _all: true } }),
    prisma.task.groupBy({
      by: ['assigneeId'],
      where: { ...taskScope, column: { isDone: true } },
      _count: { _all: true },
    }),
  ]);
  const active = new Map(activeCounts.map((row) => [row.assigneeId, row._count._all]));
  const done = new Map(doneCounts.map((row) => [row.assigneeId, row._count._all]));

  return {
    workspace,
    members: workspace.members.map((member) =>
      toPublicMember(member, {
        activeTaskCount: active.get(member.userId) ?? 0,
        doneTaskCount: done.get(member.userId) ?? 0,
      }),
    ),
  };
}

export async function updateWorkspace(workspaceId, input) {
  if (input.slug) {
    const existing = await prisma.workspace.findUnique({ where: { slug: input.slug } });
    if (existing && existing.id !== workspaceId) {
      throw new AppError(409, 'WORKSPACE_SLUG_TAKEN', 'That workspace slug is already taken.');
    }
  }

  try {
    const workspace = await prisma.workspace.update({
      where: { id: workspaceId },
      data: input,
    });
    return workspace;
  } catch (error) {
    if (error.code === 'P2002') {
      throw new AppError(409, 'WORKSPACE_SLUG_TAKEN', 'That workspace slug is already taken.');
    }
    throw error;
  }
}

export async function transferOwnership(workspaceId, currentOwnerId, targetUserId) {
  if (targetUserId === currentOwnerId) {
    throw new AppError(400, 'OWNERSHIP_TRANSFER_INVALID', 'You already own this workspace.');
  }

  const targetMembership = await prisma.workspaceMember.findUnique({
    where: { workspaceId_userId: { workspaceId, userId: targetUserId } },
  });
  if (!targetMembership) {
    throw new AppError(404, 'MEMBER_NOT_FOUND', 'That user is not a member of this workspace.');
  }

  await prisma.$transaction(
    async (transaction) => {
      const promoted = await transaction.workspaceMember.updateMany({
        where: { workspaceId, userId: targetUserId, role: { not: 'owner' } },
        data: { role: 'owner' },
      });
      if (promoted.count !== 1) {
        throw new AppError(409, 'OWNERSHIP_TRANSFER_CONFLICT', 'Ownership changed. Please retry.');
      }
      await transaction.workspaceMember.updateMany({
        where: { workspaceId, userId: currentOwnerId, role: 'owner' },
        data: { role: 'admin' },
      });
    },
    { maxWait: 10000, timeout: 30000 },
  );
}

async function findMemberOrThrow(workspaceId, userId) {
  const member = await prisma.workspaceMember.findUnique({
    where: { workspaceId_userId: { workspaceId, userId } },
    include: { user: true },
  });
  if (!member) {
    throw new AppError(404, 'MEMBER_NOT_FOUND', 'That user is not a member of this workspace.');
  }
  return member;
}

export async function changeMemberRole(workspaceId, actor, targetUserId, role) {
  if (targetUserId === actor.userId) {
    throw new AppError(
      400,
      'MEMBER_ROLE_SELF',
      'You cannot change your own role. Ask another owner or admin.',
    );
  }
  const target = await findMemberOrThrow(workspaceId, targetUserId);
  // The owner can never be demoted here, so the workspace always keeps one.
  if (target.role === 'owner') {
    throw new AppError(
      400,
      'OWNER_PROTECTED',
      'The workspace owner cannot be demoted. Transfer ownership instead.',
    );
  }
  if (!canManageMember(actor.role, actor.userId, target) || !canAssignRole(actor.role, role)) {
    throw new AppError(403, 'WORKSPACE_FORBIDDEN', "You cannot change that member's role.");
  }
  if (target.role === role) return toPublicMember(target);

  const updated = await prisma.$transaction(async (transaction) => {
    const changed = await transaction.workspaceMember.updateMany({
      where: { workspaceId, userId: targetUserId, role: target.role },
      data: { role },
    });
    if (changed.count !== 1) {
      throw new AppError(409, 'MEMBER_ROLE_CONFLICT', 'That member changed. Refresh and retry.');
    }
    const fresh = await transaction.workspaceMember.findUnique({
      where: { workspaceId_userId: { workspaceId, userId: targetUserId } },
      include: { user: true },
    });
    await recordActivity(transaction, {
      workspaceId,
      userId: actor.userId,
      action: 'member_role_changed',
      metadata: { userId: targetUserId, from: target.role, to: role },
    });
    return fresh;
  }, transactionOptions);

  return toPublicMember(updated);
}

export async function removeMember(workspaceId, actor, targetUserId) {
  if (targetUserId === actor.userId) {
    throw new AppError(400, 'MEMBER_REMOVE_SELF', 'You cannot remove yourself from the workspace.');
  }
  const target = await findMemberOrThrow(workspaceId, targetUserId);
  if (target.role === 'owner') {
    throw new AppError(
      400,
      'OWNER_PROTECTED',
      'The workspace owner cannot be removed. Transfer ownership first.',
    );
  }
  if (!canManageMember(actor.role, actor.userId, target)) {
    throw new AppError(403, 'WORKSPACE_FORBIDDEN', 'You cannot remove that member.');
  }

  await prisma.$transaction(async (transaction) => {
    const removed = await transaction.workspaceMember.deleteMany({
      where: { workspaceId, userId: targetUserId, role: { not: 'owner' } },
    });
    if (removed.count !== 1) {
      throw new AppError(409, 'MEMBER_REMOVE_CONFLICT', 'That member changed. Refresh and retry.');
    }
    // Their tasks stay on the boards but become unassigned.
    await transaction.task.updateMany({
      where: { assigneeId: targetUserId, project: { workspaceId } },
      data: { assigneeId: null },
    });
    await recordActivity(transaction, {
      workspaceId,
      userId: actor.userId,
      action: 'member_removed',
      metadata: { userId: targetUserId, fullName: target.user.fullName },
    });
  }, transactionOptions);
}

export async function getMemberTasks(workspaceId, targetUserId) {
  await findMemberOrThrow(workspaceId, targetUserId);
  const tasks = await prisma.task.findMany({
    where: { assigneeId: targetUserId, archivedAt: null, project: { workspaceId } },
    include: { project: true, column: true },
    orderBy: { createdAt: 'desc' },
    take: 50,
  });
  return tasks.map((task) => ({
    id: task.id,
    title: task.title,
    priority: task.priority,
    dueDate: task.dueDate,
    completedAt: task.completedAt,
    projectId: task.projectId,
    projectName: task.project.name,
    columnName: task.column.name,
    isDone: task.column.isDone,
  }));
}

export async function getWorkspaceActivity(workspaceId, { limit = 50, before } = {}) {
  const activities = await prisma.activity.findMany({
    where: { workspaceId, ...(before ? { createdAt: { lt: new Date(before) } } : {}) },
    include: { user: true, project: true },
    orderBy: { createdAt: 'desc' },
    take: Math.min(limit, 100),
  });
  return activities.map((activity) => ({
    ...toPublicActivity(activity),
    projectName: activity.project?.name ?? null,
  }));
}
