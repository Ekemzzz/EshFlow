export function notificationText(notification) {
  const { type, metadata = {}, actorName } = notification;
  const actor = actorName ?? 'Someone';
  const task = metadata.taskTitle ?? 'a task';
  switch (type) {
    case 'task_assigned':
      return `${actor} assigned you to "${task}"`;
    case 'task_reassigned':
      return `${actor} reassigned "${task}" to you`;
    case 'comment_added':
      return `${actor} commented on "${task}"`;
    case 'mention':
      return `${actor} mentioned you on "${task}"`;
    case 'deadline_soon':
      return `"${task}" is due soon`;
    default:
      return 'You have a new update';
  }
}
