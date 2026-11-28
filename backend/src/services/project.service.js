import { prisma } from '../config/database.js';
import { AppError } from '../errors/app-error.js';
import { toPublicActivity, toPublicColumn, toPublicProject } from '../lib/project-serializer.js';
import { recordActivity } from './activity.service.js';

const defaultColumns = [
  { name: 'To Do', position: 0, isDone: false },
  { name: 'In Progress', position: 1, isDone: false },
  { name: 'Done', position: 2, isDone: true },
];

const transactionOptions = { maxWait: 10000, timeout: 30000 };

async function taskStatsByProject(projectIds) {
  if (projectIds.length === 0) return new Map();
  const [totals, dones] = await Promise.all([
    prisma.task.groupBy({
      by: ['projectId'],
      where: { projectId: { in: projectIds }, archivedAt: null },
      _count: { _all: true },
    }),
    prisma.task.groupBy({
      by: ['projectId'],
      where: { projectId: { in: projectIds }, archivedAt: null, column: { isDone: true } },
      _count: { _all: true },
    }),
  ]);
  const stats = new Map(projectIds.map((id) => [id, { totalTasks: 0, doneTasks: 0 }]));
  totals.forEach((row) => {
    stats.get(row.projectId).totalTasks = row._count._all;
  });
  dones.forEach((row) => {
    stats.get(row.projectId).doneTasks = row._count._all;
  });
  return stats;
}

function toDate(value) {
  return value ? new Date(value) : null;
}

export async function createProject(workspaceId, userId, input) {
  const project = await prisma.$transaction(async (transaction) => {
    const created = await transaction.project.create({
      data: {
        workspaceId,
        name: input.name,
        description: input.description || null,
        dueDate: toDate(input.dueDate),
        createdById: userId,
      },
      include: { createdBy: true },
    });
    await transaction.boardColumn.createMany({
      data: defaultColumns.map((column) => ({ ...column, projectId: created.id })),
    });
    await recordActivity(transaction, {
      workspaceId,
      projectId: created.id,
      userId,
      action: 'project_created',
      metadata: { name: created.name },
    });
    return created;
  }, transactionOptions);

  return toPublicProject(project, { totalTasks: 0, doneTasks: 0 });
}

export async function listProjects(workspaceId, query) {
  const where = { workspaceId };
  if (query.status === 'active') where.archivedAt = null;
  if (query.status === 'archived') where.archivedAt = { not: null };
  if (query.search) where.name = { contains: query.search, mode: 'insensitive' };

  const projects = await prisma.project.findMany({
    where,
    include: { createdBy: true },
    orderBy: { createdAt: 'desc' },
  });
  const stats = await taskStatsByProject(projects.map((project) => project.id));
  return projects.map((project) => toPublicProject(project, stats.get(project.id)));
}

export async function getProjectDetails(projectId) {
  const project = await prisma.project.findUnique({
    where: { id: projectId },
    include: {
      createdBy: true,
      columns: { orderBy: { position: 'asc' } },
      activities: {
        include: { user: true },
        orderBy: { createdAt: 'desc' },
        take: 20,
      },
    },
  });
  if (!project) throw new AppError(404, 'PROJECT_NOT_FOUND', 'Project not found.');

  const [stats, columnCounts] = await Promise.all([
    taskStatsByProject([projectId]),
    prisma.task.groupBy({
      by: ['columnId'],
      where: { projectId, archivedAt: null },
      _count: { _all: true },
    }),
  ]);
  const countsByColumn = new Map(columnCounts.map((row) => [row.columnId, row._count._all]));

  return {
    project: toPublicProject(project, stats.get(projectId)),
    columns: project.columns.map((column) =>
      toPublicColumn(column, countsByColumn.get(column.id) ?? 0),
    ),
    activity: project.activities.map(toPublicActivity),
  };
}

export async function updateProject(projectId, userId, input) {
  const data = {};
  if (input.name !== undefined) data.name = input.name;
  if (input.description !== undefined) data.description = input.description || null;
  if (input.dueDate !== undefined) data.dueDate = toDate(input.dueDate);

  const project = await prisma.$transaction(async (transaction) => {
    const updated = await transaction.project.update({
      where: { id: projectId },
      data,
      include: { createdBy: true },
    });
    await recordActivity(transaction, {
      workspaceId: updated.workspaceId,
      projectId,
      userId,
      action: 'project_updated',
      metadata: { fields: Object.keys(data) },
    });
    return updated;
  }, transactionOptions);

  const stats = await taskStatsByProject([projectId]);
  return toPublicProject(project, stats.get(projectId));
}

async function setArchived(projectId, userId, archived) {
  const project = await prisma.$transaction(async (transaction) => {
    const result = await transaction.project.updateMany({
      where: { id: projectId, archivedAt: archived ? null : { not: null } },
      data: { archivedAt: archived ? new Date() : null },
    });
    if (result.count !== 1) {
      throw new AppError(
        409,
        archived ? 'PROJECT_ALREADY_ARCHIVED' : 'PROJECT_NOT_ARCHIVED',
        archived ? 'Project is already archived.' : 'Project is not archived.',
      );
    }
    const updated = await transaction.project.findUnique({
      where: { id: projectId },
      include: { createdBy: true },
    });
    await recordActivity(transaction, {
      workspaceId: updated.workspaceId,
      projectId,
      userId,
      action: archived ? 'project_archived' : 'project_restored',
      metadata: { name: updated.name },
    });
    return updated;
  }, transactionOptions);

  const stats = await taskStatsByProject([projectId]);
  return toPublicProject(project, stats.get(projectId));
}

export function archiveProject(projectId, userId) {
  return setArchived(projectId, userId, true);
}

export function restoreProject(projectId, userId) {
  return setArchived(projectId, userId, false);
}
