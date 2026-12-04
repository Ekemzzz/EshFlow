import { z } from 'zod';

const taskTitle = z.string().trim().min(1).max(200);
const taskDescription = z.string().trim().max(2000);
const priority = z.enum(['low', 'medium', 'high', 'urgent']);
const dueDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Use a YYYY-MM-DD date.')
  .nullable();
const assigneeId = z.string().uuid().nullable();

export const createTaskSchema = z.object({
  columnId: z.string().uuid(),
  title: taskTitle,
  description: taskDescription.optional(),
  priority: priority.optional(),
  assigneeId: assigneeId.optional(),
  dueDate: dueDate.optional(),
});

// The assistant reuses the same field rules, but every field is optional here:
// an action card can be shown with a blank assignee or due date, and columnId
// is resolved separately. Apply still goes through createTaskSchema.
export const proposalTaskFieldsSchema = z.object({
  title: taskTitle,
  description: taskDescription.optional(),
  priority: priority.optional(),
  assigneeId: assigneeId.optional(),
  dueDate: dueDate.optional(),
});

export const updateTaskSchema = z
  .object({
    columnId: z.string().uuid().optional(),
    title: taskTitle.optional(),
    description: taskDescription.optional(),
    priority: priority.optional(),
    assigneeId: assigneeId.optional(),
    dueDate: dueDate.optional(),
  })
  .refine((value) => Object.keys(value).length > 0, 'Provide at least one task field.');

export const moveTaskSchema = z.object({
  columnId: z.string().uuid(),
  // Omitted position appends to the end of the target column.
  position: z.number().int().min(0).optional(),
});

export const listTasksQuerySchema = z.object({
  status: z.enum(['active', 'archived']).default('active'),
  columnId: z.string().uuid().optional(),
  assigneeId: z.union([z.string().uuid(), z.literal('unassigned')]).optional(),
  priority: priority.optional(),
  search: z.string().trim().max(100).optional(),
  sort: z.enum(['position', 'dueDate', 'priority', 'createdAt']).default('position'),
});
