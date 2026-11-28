import {
  listNotifications,
  markAllNotificationsRead,
  markNotificationRead,
  updateNotificationPreferences,
} from '../services/notification.service.js';

export async function getNotifications(request, response) {
  const data = await listNotifications(request.auth.userId);
  response.json(data);
}

export async function postNotificationRead(request, response) {
  const notification = await markNotificationRead(
    request.auth.userId,
    request.params.notificationId,
  );
  response.json({ notification });
}

export async function postAllNotificationsRead(request, response) {
  const result = await markAllNotificationsRead(request.auth.userId);
  response.json(result);
}

export async function patchNotificationPreferences(request, response) {
  const preferences = await updateNotificationPreferences(request.auth.userId, request.body);
  response.json({ preferences });
}
