import { z } from 'zod';

export const commentBodySchema = z.object({
  body: z.string().trim().min(1).max(2000),
});

export const attachmentFileQuerySchema = z.object({
  disposition: z.enum(['inline', 'attachment']).default('attachment'),
});
