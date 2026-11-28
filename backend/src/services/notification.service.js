import { prisma } from '../config/database.js';
import { env } from '../config/env.js';
import { logger } from '../config/logger.js';
import { AppError } from '../errors/app-error.js';
import { toPublicNotification } from '../lib/notification-serializer.js';
import { sendNotificationEmail } from './email.service.js';
import { emitToUser } from './realtime.service.js';

const preferenceFieldByType = {
  task_assigned: 'notifyOnAssignment',
  task_reassigned: 'notifyOnAssignment',
  comment_added: 'notifyOnComments',
  mention: 'notifyOnMentions',
  deadline_soon: 'notifyOnDeadlines',
};

export const notificationPreferenceFields = [
  'notifyOnAssignment',
  'notifyOnComments',
  'notifyOnMentions',
  'notifyOnDeadlines',
  'emailNotifications',
];

function notificationContent(type, metadata) {
  const taskTitle = metadata.taskTitle ?? 'a task';
  const actorName = metadata.actorName ?? 'A teammate';
  const where = metadata.projectName ? ` in ${metadata.projectName}` : '';
  switch (type) {
    case 'task_assigned':
    case 'task_reassigned':
      return {
        subject: `Task assigned: ${taskTitle}`,
        text: `${actorName} assigned you to "${taskTitle}"${where}.`,
      };
    case 'comment_added':
      return {
        subject: `New comment on ${taskTitle}`,
        text: `${actorName} commented on "${taskTitle}"${where}: ${metadata.commentPreview ?? ''}`,
      };
    case 'mention':
      return {
        subject: `You were mentioned on ${taskTitle}`,
        text: `${actorName} mentioned you in a comment on "${taskTitle}"${where}: ${metadata.commentPreview ?? ''}`,
      };
    case 'deadline_soon':
      return {
        subject: `Deadline approaching: ${taskTitle}`,
        text: `"${taskTitle}"${where} is due at ${metadata.dueDate ?? 'its deadline'}.`,
      };
    default:
      return { subject: 'Eshflow update', text: 'You have a new update in Eshflow.' };
  }
}

// Notifications are best-effort side effects: they are created after the
// triggering change has committed, and a failure here never rolls back the
// comment, assignment, or move that caused it.
export async function notifyUser({
  userId,
  workspaceId = null,
  projectId = null,
  taskId = null,
  commentId = null,
  actorId = null,
  type,
  metadata = {},
}) {
  if (userId === actorId) return null;

  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      email: true,
      emailNotifications: true,
      notifyOnAssignment: true,
      notifyOnComments: true,
      notifyOnMentions: true,
      notifyOnDeadlines: true,
    },
  });
  const preferenceField = preferenceFieldByType[type];
  if (!user || (preferenceField && !user[preferenceField])) return null;

  const notification = await prisma.notification.create({
    data: { userId, workspaceId, projectId, taskId, commentId, actorId, type, metadata },
    include: { actor: true },
  });
  const publicNotification = toPublicNotification(notification);
  emitToUser(userId, 'notification:new', { notification: publicNotification });

  if (user.emailNotifications && env.EMAIL_PROVIDER !== 'disabled') {
    const content = notificationContent(type, metadata);
    try {
      await sendNotificationEmail({
        to: user.email,
        subject: content.subject,
        text: content.text,
        url: `${env.FRONTEND_URL}/projects`,
      });
    } catch (error) {
      logger.error({ err: error, notificationType: type }, 'Notification email failed');
    }
  }

  return publicNotification;
}

export function safeNotify(payload) {
  return notifyUser(payload).catch((error) => {
    logger.error({ err: error, notificationType: payload.type }, 'Notification creation failed');
    return null;
  });
}

export async function listNotifications(userId) {
  const [notifications, unreadCount] = await Promise.all([
    prisma.notification.findMany({
      where: { userId },
      include: { actor: true },
      orderBy: { createdAt: 'desc' },
      take: 50,
    }),
    prisma.notification.count({ where: { userId, readAt: null } }),
  ]);
  return { notifications: notifications.map(toPublicNotification), unreadCount };
}

export async function markNotificationRead(userId, notificationId) {
  const result = await prisma.notification.updateMany({
    where: { id: notificationId, userId, readAt: null },
    data: { readAt: new Date() },
  });
  if (result.count !== 1) {
    throw new AppError(404, 'NOTIFICATION_NOT_FOUND', 'Notification not found.');
  }
  const notification = await prisma.notification.findUnique({
    where: { id: notificationId },
    include: { actor: true },
  });
  return toPublicNotification(notification);
}

export async function markAllNotificationsRead(userId) {
  const result = await prisma.notification.updateMany({
    where: { userId, readAt: null },
    data: { readAt: new Date() },
  });
  return { updated: result.count };
}

export async function updateNotificationPreferences(userId, input) {
  const data = {};
  for (const field of notificationPreferenceFields) {
    if (input[field] !== undefined) data[field] = input[field];
  }
  const user = await prisma.user.update({ where: { id: userId }, data });
  return Object.fromEntries(notificationPreferenceFields.map((field) => [field, user[field]]));
}

// Approaching-deadline reminders: active, unfinished, assigned tasks due in
// the next 24 hours. One reminder per task per user per day (deduped against
// notifications already created today), so repeated sweeps stay quiet.
export async function runDeadlineReminderSweep(now = new Date()) {
  const horizon = new Date(now.getTime() + 24 * 60 * 60 * 1000);
  const startOfDay = new Date(now);
  startOfDay.setUTCHours(0, 0, 0, 0);

  const tasks = await prisma.task.findMany({
    where: {
      archivedAt: null,
      completedAt: null,
      assigneeId: { not: null },
      dueDate: { gt: now, lte: horizon },
    },
    include: { project: true },
  });

  let created = 0;
  for (const task of tasks) {
    const existing = await prisma.notification.findFirst({
      where: {
        userId: task.assigneeId,
        taskId: task.id,
        type: 'deadline_soon',
        createdAt: { gte: startOfDay },
      },
    });
    if (existing) continue;
    const notification = await notifyUser({
      userId: task.assigneeId,
      workspaceId: task.project.workspaceId,
      projectId: task.projectId,
      taskId: task.id,
      type: 'deadline_soon',
      metadata: {
        taskTitle: task.title,
        projectName: task.project.name,
        dueDate: task.dueDate.toISOString(),
      },
    });
    if (notification) created += 1;
  }
  return created;
}
