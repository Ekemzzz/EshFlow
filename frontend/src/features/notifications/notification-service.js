import { apiRequest } from '../../lib/api-client';

export function listNotifications() {
  return apiRequest('/notifications');
}

export function markNotificationRead(notificationId) {
  return apiRequest(`/notifications/${notificationId}/read`, { method: 'POST' });
}

export function markAllNotificationsRead() {
  return apiRequest('/notifications/read-all', { method: 'POST' });
}

export function updateNotificationPreferences(preferences) {
  return apiRequest('/users/me/notification-preferences', { method: 'PATCH', body: preferences });
}
