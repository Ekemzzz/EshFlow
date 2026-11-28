import { z } from 'zod';

// Cursor pagination for activity feeds: request older pages by passing the
// createdAt of the last item seen. Limit is clamped server-side.
export const activityQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(50),
  before: z.string().datetime().optional(),
});
