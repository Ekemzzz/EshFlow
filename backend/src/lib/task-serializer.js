export function toPublicTask(task) {
  return {
    id: task.id,
    projectId: task.projectId,
    columnId: task.columnId,
    title: task.title,
    description: task.description,
    priority: task.priority,
    position: task.position,
    dueDate: task.dueDate,
    completedAt: task.completedAt,
    archivedAt: task.archivedAt,
    assigneeId: task.assigneeId,
    assigneeName: task.assignee?.fullName ?? null,
    createdById: task.createdById,
    createdByName: task.createdBy?.fullName ?? null,
    createdAt: task.createdAt,
    updatedAt: task.updatedAt,
  };
}
