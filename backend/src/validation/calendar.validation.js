import { z } from 'zod';
import { dateKey, daySpan, parseDateOnly } from '../lib/dates.js';

// Round-trip check: some engines roll impossible dates (2026-02-30) forward
// instead of rejecting them, so the parsed key must equal the input.
export const dateOnly = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Use a YYYY-MM-DD date.')
  .refine((value) => dateKey(parseDateOnly(value)) === value, 'That date does not exist.');

export const calendarQuerySchema = z
  .object({
    from: dateOnly,
    to: dateOnly,
    projectId: z.string().uuid().optional(),
    assigneeId: z.union([z.string().uuid(), z.literal('unassigned')]).optional(),
    includeCompleted: z
      .enum(['true', 'false'])
      .default('false')
      .transform((value) => value === 'true'),
  })
  .refine((value) => value.from <= value.to, 'The start date must be on or before the end date.')
  .refine((value) => daySpan(value.from, value.to) <= 120, 'The range cannot exceed 120 days.');
