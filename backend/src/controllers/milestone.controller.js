import {
  addMilestone,
  deleteMilestone,
  listMilestones,
  updateMilestone,
} from '../services/milestone.service.js';

export async function getMilestones(request, response) {
  const milestones = await listMilestones(request.project.id);
  response.json({ milestones });
}

export async function postMilestone(request, response) {
  const milestone = await addMilestone(request.project, request.auth.userId, request.body);
  response.status(201).json({ milestone });
}

export async function patchMilestone(request, response) {
  const milestone = await updateMilestone(
    request.project,
    request.milestone,
    request.auth.userId,
    request.body,
  );
  response.json({ milestone });
}

export async function deleteMilestoneController(request, response) {
  await deleteMilestone(request.project, request.milestone, request.auth.userId);
  response.status(204).send();
}
