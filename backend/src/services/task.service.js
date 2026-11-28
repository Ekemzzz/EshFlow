import { prisma } from '../config/database.js';
import { AppError } from '../errors/app-error.js';
import { toPublicActivity } from '../lib/project-serializer.js';
import { toPublicTask } from '../lib/task-serializer.js';
import { sortTasks } from '../lib/task-sort.js';
import { recordActivity } from './activity.service.js';
import { safeNotify } from './notification.service.js';
import { emitToWorkspace } from './realtime.service.js';

const transactionOptions = { maxWait: 10000, timeout: 30000 };
const taskIncludes = { assignee: true, createdBy: true };

function toDate(value) {
  return value ? new Date(value) : null;
}

async function assertColumnInProject(client, projectId, columnId) {
  const column = await client.boardColumn.findFirst({ where: { id: columnId, projectId } });
  if (!column) {
    throw new AppError(
      400,
      'COLUMN_NOT_IN_PROJECT',
      'That column does not belong to this project.',
    );
  }
  return column;
}

async function assertAssigneeInWorkspace(client, workspaceId, assigneeId) {
  const membership = await client.workspaceMember.findUnique({
    where: { workspaceId_userId: { workspaceId, userId: assigneeId } },
  });
  if (!membership) {
    throw new AppError(
      400,
      'ASSIGNEE_NOT_IN_WORKSPACE',
      'The assignee must be a member of this workspace.',
    );
  }
}

async function nextPosition(client, projectId, columnId) {
  const aggregate = await client.task.aggregate({
    where: { projectId, columnId, archivedAt: null },
    _max: { position: true },
  });
  return (aggregate._max.position ?? -1) + 1;
}

export async function createTask(project, userId, input) {
  await assertColumnInProject(prisma, project.id, input.columnId);
  if (input.assigneeId) {
    await assertAssigneeInWorkspace(prisma, project.workspaceId, input.assigneeId);
  }

  const task = await prisma.$transaction(async (transaction) => {
    const created = await transaction.task.create({
      data: {
        projectId: project.id,
        columnId: input.columnId,
        title: input.title,
        description: input.description || null,
        priority: input.priority ?? 'medium',
        assigneeId: input.assigneeId ?? null,
        dueDate: toDate(input.dueDate),
        position: await nextPosition(transaction, project.id, input.columnId),
        createdById: userId,
      },
      include: taskIncludes,
    });
    await recordActivity(transaction, {
      workspaceId: project.workspaceId,
      projectId: project.id,
      taskId: created.id,
      userId,
      action: 'task_created',
      metadata: { title: created.title },
    });
    return created;
  }, transactionOptions);

  const publicTask = toPublicTask(task);
  emitToWorkspace(project.workspaceId, 'task:created', { task: publicTask, projectId: project.id });
  if (task.assigneeId) {
    await safeNotify({
      userId: task.assigneeId,
      workspaceId: project.workspaceId,
      projectId: project.id,
      taskId: task.id,
      actorId: userId,
      type: 'task_assigned',
      metadata: {
        taskTitle: task.title,
        projectName: project.name,
        actorName: task.createdBy?.fullName,
      },
    });
  }
  return publicTask;
}

export async function listTasks(projectId, query) {
  const where = {
    projectId,
    archivedAt: query.status === 'active' ? null : { not: null },
  };
  if (query.columnId) where.columnId = query.columnId;
  if (query.assigneeId) {
    where.assigneeId = query.assigneeId === 'unassigned' ? null : query.assigneeId;
  }
  if (query.priority) where.priority = query.priority;
  if (query.search) where.title = { contains: query.search, mode: 'insensitive' };

  const tasks = await prisma.task.findMany({ where, include: taskIncludes });
  return sortTasks(tasks, query.sort).map(toPublicTask);
}

export async function getTaskDetails(taskId) {
  const task = await prisma.task.findUnique({
    where: { id: taskId },
    include: {
      ...taskIncludes,
      column: true,
      activities: {
        include: { user: true },
        orderBy: { createdAt: 'desc' },
        take: 20,
      },
    },
  });
  if (!task) throw new AppError(404, 'TASK_NOT_FOUND', 'Task not found.');

  return {
    task: toPublicTask(task),
    columnName: task.column.name,
    activity: task.activities.map(toPublicActivity),
  };
}

function updateAction(task, input, data) {
  if (input.assigneeId !== undefined && input.assigneeId !== task.assigneeId) {
    if (input.assigneeId === null) return { action: 'task_unassigned', metadata: {} };
    return {
      action: task.assigneeId ? 'task_reassigned' : 'task_assigned',
      metadata: { assigneeId: input.assigneeId },
    };
  }
  return { action: 'task_updated', metadata: { fields: Object.keys(data) } };
}

// Moves a task inside an open transaction. The guard update only succeeds
// while the task still sits where the caller last saw it, so two users
// dragging the same task cannot silently corrupt each other's ordering.
export async function moveTaskInTransaction(transaction, project, task, userId, input) {
  if (task.archivedAt) {
    throw new AppError(400, 'TASK_ARCHIVED', 'Archived tasks cannot be moved.');
  }
  const targetColumn = await assertColumnInProject(transaction, project.id, input.columnId);
  const sourceColumn =
    task.columnId === targetColumn.id
      ? targetColumn
      : await transaction.boardColumn.findUnique({ where: { id: task.columnId } });

  const targetTasks = await transaction.task.findMany({
    where: {
      projectId: project.id,
      columnId: targetColumn.id,
      archivedAt: null,
      id: { not: task.id },
    },
    orderBy: { position: 'asc' },
    select: { id: true },
  });
  const position = input.position ?? targetTasks.length;
  if (!Number.isInteger(position) || position < 0 || position > targetTasks.length) {
    throw new AppError(400, 'TASK_POSITION_INVALID', 'That position is outside the column.');
  }

  const sameColumn = task.columnId === targetColumn.id;
  if (sameColumn && task.position === position) {
    return transaction.task.findUnique({ where: { id: task.id }, include: taskIncludes });
  }

  // The board column is the workflow source of truth: entering a done column
  // stamps completion, leaving it clears the stamp, moving within done keeps it.
  const completedAt = targetColumn.isDone
    ? sourceColumn.isDone
      ? task.completedAt
      : new Date()
    : null;

  const moved = await transaction.task.updateMany({
    where: { id: task.id, columnId: task.columnId, position: task.position },
    data: { columnId: targetColumn.id, position, completedAt, updatedAt: new Date() },
  });
  if (moved.count !== 1) {
    throw new AppError(
      409,
      'TASK_MOVE_CONFLICT',
      'Someone else moved this task. The board has been refreshed.',
    );
  }

  const scope = { projectId: project.id, archivedAt: null, id: { not: task.id } };
  if (sameColumn) {
    await transaction.task.updateMany({
      where: {
        ...scope,
        columnId: targetColumn.id,
        position:
          position > task.position
            ? { gt: task.position, lte: position }
            : { gte: position, lt: task.position },
      },
      data: { position: position > task.position ? { decrement: 1 } : { increment: 1 } },
    });
  } else {
    await transaction.task.updateMany({
      where: { ...scope, columnId: task.columnId, position: { gt: task.position } },
      data: { position: { decrement: 1 } },
    });
    await transaction.task.updateMany({
      where: { ...scope, columnId: targetColumn.id, position: { gte: position } },
      data: { position: { increment: 1 } },
    });
  }

  const activityBase = {
    workspaceId: project.workspaceId,
    projectId: project.id,
    taskId: task.id,
    userId,
  };
  await recordActivity(transaction, {
    ...activityBase,
    action: 'task_moved',
    metadata: { fromColumnId: task.columnId, toColumnId: targetColumn.id, position },
  });
  if (targetColumn.isDone !== sourceColumn.isDone) {
    await recordActivity(transaction, {
      ...activityBase,
      action: targetColumn.isDone ? 'task_completed' : 'task_reopened',
      metadata: {},
    });
  }

  return transaction.task.findUnique({ where: { id: task.id }, include: taskIncludes });
}

export async function moveTask(project, task, userId, input) {
  const updated = await prisma.$transaction(
    (transaction) => moveTaskInTransaction(transaction, project, task, userId, input),
    transactionOptions,
  );
  const publicTask = toPublicTask(updated);
  emitToWorkspace(project.workspaceId, 'task:moved', { task: publicTask, projectId: project.id });
  return publicTask;
}

export async function updateTask(project, task, userId, input) {
  const columnChange = input.columnId !== undefined && input.columnId !== task.columnId;
  if (columnChange) {
    await assertColumnInProject(prisma, project.id, input.columnId);
  }
  if (input.assigneeId) {
    await assertAssigneeInWorkspace(prisma, project.workspaceId, input.assigneeId);
  }

  const data = {};
  if (input.title !== undefined) data.title = input.title;
  if (input.description !== undefined) data.description = input.description || null;
  if (input.priority !== undefined) data.priority = input.priority;
  if (input.dueDate !== undefined) data.dueDate = toDate(input.dueDate);
  if (input.assigneeId !== undefined) data.assigneeId = input.assigneeId;
  const { action, metadata } = updateAction(task, input, data);

  const updated = await prisma.$transaction(async (transaction) => {
    let result = task;
    if (Object.keys(data).length > 0) {
      result = await transaction.task.update({
        where: { id: task.id },
        data,
        include: taskIncludes,
      });
      await recordActivity(transaction, {
        workspaceId: project.workspaceId,
        projectId: project.id,
        taskId: task.id,
        userId,
        action,
        metadata,
      });
    }
    if (columnChange) {
      // Column edits go through the same movement engine as drag and drop.
      return moveTaskInTransaction(transaction, project, result, userId, {
        columnId: input.columnId,
      });
    }
    return result;
  }, transactionOptions);

  const publicTask = toPublicTask(updated);
  emitToWorkspace(project.workspaceId, 'task:updated', { task: publicTask, projectId: project.id });
  if ((action === 'task_assigned' || action === 'task_reassigned') && input.assigneeId) {
    await safeNotify({
      userId: input.assigneeId,
      workspaceId: project.workspaceId,
      projectId: project.id,
      taskId: task.id,
      actorId: userId,
      type: action,
      metadata: {
        taskTitle: updated.title,
        projectName: project.name,
        actorName: updated.createdBy?.fullName,
      },
    });
  }
  return publicTask;
}

async function setArchived(project, task, userId, archived) {
  const updated = await prisma.$transaction(async (transaction) => {
    const result = await transaction.task.updateMany({
      where: { id: task.id, archivedAt: archived ? null : { not: null } },
      // Archived tasks leave the ordering (position -1); restoring appends.
      data: archived
        ? { archivedAt: new Date(), position: -1 }
        : {
            archivedAt: null,
            position: await nextPosition(transaction, project.id, task.columnId),
          },
    });
    if (result.count !== 1) {
      throw new AppError(
        409,
        archived ? 'TASK_ALREADY_ARCHIVED' : 'TASK_NOT_ARCHIVED',
        archived ? 'Task is already archived.' : 'Task is not archived.',
      );
    }
    const fresh = await transaction.task.findUnique({
      where: { id: task.id },
      include: taskIncludes,
    });
    await recordActivity(transaction, {
      workspaceId: project.workspaceId,
      projectId: project.id,
      taskId: task.id,
      userId,
      action: archived ? 'task_archived' : 'task_restored',
      metadata: { title: fresh.title },
    });
    return fresh;
  }, transactionOptions);

  const publicTask = toPublicTask(updated);
  emitToWorkspace(project.workspaceId, archived ? 'task:archived' : 'task:restored', {
    task: publicTask,
    projectId: project.id,
  });
  return publicTask;
}

export function archiveTask(project, task, userId) {
  return setArchived(project, task, userId, true);
}

export function restoreTask(project, task, userId) {
  return setArchived(project, task, userId, false);
}
