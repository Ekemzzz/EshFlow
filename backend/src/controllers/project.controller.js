import {
  archiveProject,
  createProject,
  getProjectDetails,
  listProjects,
  restoreProject,
  updateProject,
} from '../services/project.service.js';

export async function postProject(request, response) {
  const project = await createProject(request.workspace.id, request.auth.userId, request.body);
  response.status(201).json({ project });
}

export async function getProjects(request, response) {
  const projects = await listProjects(request.workspace.id, request.validatedQuery);
  response.json({ projects });
}

export async function getProject(request, response) {
  const details = await getProjectDetails(request.project.id);
  response.json(details);
}

export async function patchProject(request, response) {
  const project = await updateProject(request.project.id, request.auth.userId, request.body);
  response.json({ project });
}

export async function postArchive(request, response) {
  const project = await archiveProject(request.project.id, request.auth.userId);
  response.json({ project });
}

export async function postRestore(request, response) {
  const project = await restoreProject(request.project.id, request.auth.userId);
  response.json({ project });
}
