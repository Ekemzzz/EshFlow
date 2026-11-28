import { Router } from 'express';
import {
  deleteMilestoneController,
  getMilestones,
  patchMilestone,
  postMilestone,
} from '../controllers/milestone.controller.js';
import {
  getProject,
  getProjects,
  patchProject,
  postArchive,
  postProject,
  postRestore,
} from '../controllers/project.controller.js';
import { requireMilestone, requireProject, requireProjectManage } from '../middleware/project.js';
import { taskRouter } from './task.routes.js';
import { validateBody, validateQuery } from '../middleware/validate.js';
import { requireWorkspaceRole } from '../middleware/workspace.js';
import { asyncHandler } from '../lib/async-handler.js';
import {
  createMilestoneSchema,
  updateMilestoneSchema,
} from '../validation/milestone.validation.js';
import {
  createProjectSchema,
  listProjectsQuerySchema,
  updateProjectSchema,
} from '../validation/project.validation.js';

export const projectRouter = Router({ mergeParams: true });

projectRouter.post(
  '/',
  requireWorkspaceRole('owner', 'admin', 'member'),
  validateBody(createProjectSchema),
  asyncHandler(postProject),
);
projectRouter.get('/', validateQuery(listProjectsQuerySchema), asyncHandler(getProjects));

projectRouter.use('/:projectId', requireProject);
projectRouter.use('/:projectId/tasks', taskRouter);
projectRouter.get('/:projectId', asyncHandler(getProject));
projectRouter.patch(
  '/:projectId',
  requireProjectManage,
  validateBody(updateProjectSchema),
  asyncHandler(patchProject),
);
projectRouter.post('/:projectId/archive', requireProjectManage, asyncHandler(postArchive));
projectRouter.post('/:projectId/restore', requireProjectManage, asyncHandler(postRestore));

// Milestones are planning checkpoints on the project deadline timeline.
projectRouter.get('/:projectId/milestones', asyncHandler(getMilestones));
projectRouter.post(
  '/:projectId/milestones',
  requireProjectManage,
  validateBody(createMilestoneSchema),
  asyncHandler(postMilestone),
);
projectRouter.use('/:projectId/milestones/:milestoneId', requireMilestone);
projectRouter.patch(
  '/:projectId/milestones/:milestoneId',
  requireProjectManage,
  validateBody(updateMilestoneSchema),
  asyncHandler(patchMilestone),
);
projectRouter.delete(
  '/:projectId/milestones/:milestoneId',
  requireProjectManage,
  asyncHandler(deleteMilestoneController),
);
