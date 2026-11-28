import { z } from 'zod';

export const notificationPreferencesSchema = z.object({
  notifyOnAssignment: z.boolean().optional(),
  notifyOnComments: z.boolean().optional(),
  notifyOnMentions: z.boolean().optional(),
  notifyOnDeadlines: z.boolean().optional(),
  emailNotifications: z.boolean().optional(),
});
