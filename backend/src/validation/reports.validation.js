import { z } from 'zod';
import { daySpan } from '../lib/dates.js';
import { dateOnly } from './calendar.validation.js';

// Reports default to the last 30 days (filled in by the service using the
// viewer's "today"); a full year is the widest allowed window so daily
// completion buckets stay bounded.
export const reportsQuerySchema = z
  .object({
    from: dateOnly.optional(),
    to: dateOnly.optional(),
    projectId: z.string().uuid().optional(),
  })
  .refine(
    (value) => !value.from || !value.to || value.from <= value.to,
    'The start date must be on or before the end date.',
  )
  .refine(
    (value) => !value.from || !value.to || daySpan(value.from, value.to) <= 366,
    'The range cannot exceed 366 days.',
  );
