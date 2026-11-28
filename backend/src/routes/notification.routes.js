import { Router } from 'express';
import {
  getNotifications,
  postAllNotificationsRead,
  postNotificationRead,
} from '../controllers/notification.controller.js';
import { requireAuth } from '../middleware/auth.js';
import { validateUuidParam } from '../middleware/validate.js';
import { asyncHandler } from '../lib/async-handler.js';

export const notificationRouter = Router();

notificationRouter.use(requireAuth);
notificationRouter.get('/', asyncHandler(getNotifications));
notificationRouter.post('/read-all', asyncHandler(postAllNotificationsRead));
notificationRouter.post(
  '/:notificationId/read',
  validateUuidParam('notificationId', 'NOTIFICATION_NOT_FOUND', 'Notification not found.'),
  asyncHandler(postNotificationRead),
);
