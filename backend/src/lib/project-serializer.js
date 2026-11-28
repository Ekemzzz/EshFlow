import { computeProjectProgress } from './project-progress.js';

export function toPublicProject(project, stats) {
  return {
    id: project.id,
    workspaceId: project.workspaceId,
    name: project.name,
    description: project.description,
    dueDate: project.dueDate,
    archivedAt: project.archivedAt,
    createdById: project.createdById,
    createdByName: project.createdBy?.fullName ?? null,
    createdAt: project.createdAt,
    updatedAt: project.updatedAt,
    ...computeProjectProgress(stats.totalTasks, stats.doneTasks),
  };
}

export function toPublicColumn(column, taskCount) {
  return {
    id: column.id,
    name: column.name,
    position: column.position,
    isDone: column.isDone,
    taskCount,
  };
}

export function toPublicActivity(activity) {
  return {
    id: activity.id,
    projectId: activity.projectId,
    taskId: activity.taskId,
    action: activity.action,
    metadata: activity.metadata,
    createdAt: activity.createdAt,
    userId: activity.userId,
    userName: activity.user.fullName,
  };
}
