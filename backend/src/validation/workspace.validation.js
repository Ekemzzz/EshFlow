import { z } from 'zod';

const workspaceName = z.string().trim().min(2).max(100);
const workspaceSlug = z
  .string()
  .trim()
  .toLowerCase()
  .min(2)
  .max(100)
  .regex(
    /^[a-z0-9]+(?:-[a-z0-9]+)*$/,
    'Slug may only contain lowercase letters, numbers, and hyphens.',
  );

export const createWorkspaceSchema = z.object({
  name: workspaceName,
  slug: workspaceSlug.optional(),
});

export const updateWorkspaceSchema = z
  .object({
    name: workspaceName.optional(),
    slug: workspaceSlug.optional(),
  })
  .refine((value) => Object.keys(value).length > 0, 'Provide at least one workspace field.');

export const transferOwnershipSchema = z.object({
  userId: z.string().uuid(),
});

// Owner is excluded: the owner role only moves through transfer-ownership.
export const changeMemberRoleSchema = z.object({
  role: z.enum(['admin', 'member', 'viewer']),
});
