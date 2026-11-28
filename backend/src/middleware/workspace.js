import { z } from 'zod';
import { prisma } from '../config/database.js';
import { AppError } from '../errors/app-error.js';
import { asyncHandler } from '../lib/async-handler.js';

const workspaceIdSchema = z.string().uuid();

// Loads the workspace through the caller's membership, so every downstream
// query is scoped to a workspace the caller actually belongs to. Non-members
// receive 404 to avoid revealing which workspace ids exist.
export const requireWorkspaceMembership = asyncHandler(async (request, _response, next) => {
  const parsed = workspaceIdSchema.safeParse(request.params.workspaceId);
  if (!parsed.success) {
    throw new AppError(404, 'WORKSPACE_NOT_FOUND', 'Workspace not found.');
  }

  const membership = await prisma.workspaceMember.findUnique({
    where: {
      workspaceId_userId: { workspaceId: parsed.data, userId: request.auth.userId },
    },
    include: { workspace: true },
  });

  if (!membership) {
    throw new AppError(404, 'WORKSPACE_NOT_FOUND', 'Workspace not found.');
  }

  request.workspace = membership.workspace;
  request.membership = membership;
  next();
});

export function requireWorkspaceRole(...roles) {
  return (request, _response, next) => {
    if (!request.membership || !roles.includes(request.membership.role)) {
      return next(
        new AppError(403, 'WORKSPACE_FORBIDDEN', 'You do not have permission to do that.'),
      );
    }
    return next();
  };
}
