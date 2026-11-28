import { z } from 'zod';
import { prisma } from '../config/database.js';
import { AppError } from '../errors/app-error.js';
import { asyncHandler } from '../lib/async-handler.js';
import { canManageProject } from '../lib/project-permissions.js';

const projectIdSchema = z.string().uuid();
const milestoneIdSchema = z.string().uuid();

// Projects are always loaded inside the caller's workspace, so a project id
// from another workspace resolves to 404 instead of leaking data.
export const requireProject = asyncHandler(async (request, _response, next) => {
  const parsed = projectIdSchema.safeParse(request.params.projectId);
  if (!parsed.success) {
    throw new AppError(404, 'PROJECT_NOT_FOUND', 'Project not found.');
  }

  const project = await prisma.project.findFirst({
    where: { id: parsed.data, workspaceId: request.workspace.id },
  });
  if (!project) {
    throw new AppError(404, 'PROJECT_NOT_FOUND', 'Project not found.');
  }

  request.project = project;
  next();
});

export const requireProjectManage = (request, _response, next) => {
  if (!canManageProject(request.membership.role, request.auth.userId, request.project)) {
    return next(
      new AppError(403, 'PROJECT_FORBIDDEN', 'You do not have permission to manage this project.'),
    );
  }
  return next();
};

// Milestones resolve inside the caller's project, so ids from other projects
// or workspaces 404 instead of leaking data.
export const requireMilestone = asyncHandler(async (request, _response, next) => {
  const parsed = milestoneIdSchema.safeParse(request.params.milestoneId);
  if (!parsed.success) {
    throw new AppError(404, 'MILESTONE_NOT_FOUND', 'Milestone not found.');
  }

  const milestone = await prisma.milestone.findFirst({
    where: { id: parsed.data, projectId: request.project.id },
  });
  if (!milestone) {
    throw new AppError(404, 'MILESTONE_NOT_FOUND', 'Milestone not found.');
  }

  request.milestone = milestone;
  next();
});
