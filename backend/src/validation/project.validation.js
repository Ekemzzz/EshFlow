import { z } from 'zod';

const projectName = z.string().trim().min(2).max(100);
const projectDescription = z.string().trim().max(2000);
const dueDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Use a YYYY-MM-DD date.')
  .nullable();

export const createProjectSchema = z.object({
  name: projectName,
  description: projectDescription.optional(),
  dueDate: dueDate.optional(),
});

export const updateProjectSchema = z
  .object({
    name: projectName.optional(),
    description: projectDescription.optional(),
    dueDate: dueDate.optional(),
  })
  .refine((value) => Object.keys(value).length > 0, 'Provide at least one project field.');

export const listProjectsQuerySchema = z.object({
  status: z.enum(['active', 'archived', 'all']).default('active'),
  search: z.string().trim().max(100).optional(),
});
