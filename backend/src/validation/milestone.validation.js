import { z } from 'zod';

const milestoneTitle = z.string().trim().min(2).max(200);
const milestoneDescription = z.string().trim().max(2000);
const dueDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use a YYYY-MM-DD date.');

export const createMilestoneSchema = z.object({
  title: milestoneTitle,
  description: milestoneDescription.optional(),
  dueDate,
});

export const updateMilestoneSchema = z
  .object({
    title: milestoneTitle.optional(),
    description: milestoneDescription.optional(),
    dueDate: dueDate.optional(),
    completed: z.boolean().optional(),
  })
  .refine((value) => Object.keys(value).length > 0, 'Provide at least one milestone field.');
