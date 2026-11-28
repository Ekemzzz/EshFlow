export function toPublicNotification(notification) {
  return {
    id: notification.id,
    type: notification.type,
    workspaceId: notification.workspaceId,
    projectId: notification.projectId,
    taskId: notification.taskId,
    commentId: notification.commentId,
    actorId: notification.actorId,
    actorName: notification.actor?.fullName ?? null,
    metadata: notification.metadata,
    readAt: notification.readAt,
    createdAt: notification.createdAt,
  };
}
