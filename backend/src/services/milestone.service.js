import { prisma } from '../config/database.js';
import { toPublicMilestone } from '../lib/milestone-serializer.js';
import { recordActivity } from './activity.service.js';
import { emitToWorkspace } from './realtime.service.js';

const transactionOptions = { maxWait: 10000, timeout: 30000 };
const milestoneIncludes = { createdBy: true };

function toDate(value) {
  return value ? new Date(value) : null;
}

export async function listMilestones(projectId) {
  const milestones = await prisma.milestone.findMany({
    where: { projectId },
    include: milestoneIncludes,
    orderBy: { dueDate: 'asc' },
  });
  return milestones.map(toPublicMilestone);
}

export async function addMilestone(project, userId, input) {
  const milestone = await prisma.$transaction(async (transaction) => {
    const created = await transaction.milestone.create({
      data: {
        projectId: project.id,
        title: input.title,
        description: input.description || null,
        dueDate: toDate(input.dueDate),
        createdById: userId,
      },
      include: milestoneIncludes,
    });
    await recordActivity(transaction, {
      workspaceId: project.workspaceId,
      projectId: project.id,
      userId,
      action: 'milestone_added',
      metadata: { title: created.title },
    });
    return created;
  }, transactionOptions);

  const publicMilestone = toPublicMilestone(milestone);
  emitToWorkspace(project.workspaceId, 'milestone:added', {
    milestone: publicMilestone,
    projectId: project.id,
  });
  return publicMilestone;
}

export async function updateMilestone(project, milestone, userId, input) {
  const data = {};
  if (input.title !== undefined) data.title = input.title;
  if (input.description !== undefined) data.description = input.description || null;
  if (input.dueDate !== undefined) data.dueDate = toDate(input.dueDate);
  if (input.completed !== undefined) {
    data.completedAt = input.completed ? (milestone.completedAt ?? new Date()) : null;
  }
  const completionChanged =
    input.completed !== undefined && Boolean(milestone.completedAt) !== input.completed;
  const action = completionChanged
    ? input.completed
      ? 'milestone_completed'
      : 'milestone_reopened'
    : 'milestone_updated';

  const updated = await prisma.$transaction(async (transaction) => {
    const result = await transaction.milestone.update({
      where: { id: milestone.id },
      data,
      include: milestoneIncludes,
    });
    await recordActivity(transaction, {
      workspaceId: project.workspaceId,
      projectId: project.id,
      userId,
      action,
      metadata: { title: result.title },
    });
    return result;
  }, transactionOptions);

  const publicMilestone = toPublicMilestone(updated);
  emitToWorkspace(project.workspaceId, 'milestone:updated', {
    milestone: publicMilestone,
    projectId: project.id,
  });
  return publicMilestone;
}

export async function deleteMilestone(project, milestone, userId) {
  await prisma.$transaction(async (transaction) => {
    await transaction.milestone.delete({ where: { id: milestone.id } });
    await recordActivity(transaction, {
      workspaceId: project.workspaceId,
      projectId: project.id,
      userId,
      action: 'milestone_removed',
      metadata: { title: milestone.title },
    });
  }, transactionOptions);

  emitToWorkspace(project.workspaceId, 'milestone:deleted', {
    milestoneId: milestone.id,
    projectId: project.id,
  });
}
