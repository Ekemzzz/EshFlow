import { getCalendar } from '../services/calendar.service.js';
import { getDashboard } from '../services/dashboard.service.js';
import { getReports } from '../services/reports.service.js';
import {
  changeMemberRole,
  createWorkspace,
  getMemberTasks,
  getWorkspaceActivity,
  getWorkspaceDetails,
  listWorkspaces,
  removeMember,
  transferOwnership,
  updateWorkspace,
} from '../services/workspace.service.js';
import { toPublicWorkspace } from '../lib/workspace-serializer.js';

export async function postWorkspace(request, response) {
  const workspace = await createWorkspace(request.auth.userId, request.body);
  response.status(201).json({ workspace });
}

export async function getWorkspaces(request, response) {
  const workspaces = await listWorkspaces(request.auth.userId);
  response.json({ workspaces });
}

export async function getWorkspace(request, response) {
  const { workspace, members } = await getWorkspaceDetails(request.workspace.id);
  response.json({
    workspace: toPublicWorkspace(workspace, request.membership.role),
    members,
  });
}

export async function patchWorkspace(request, response) {
  const workspace = await updateWorkspace(request.workspace.id, request.body);
  response.json({ workspace: toPublicWorkspace(workspace, request.membership.role) });
}

export async function postOwnershipTransfer(request, response) {
  await transferOwnership(request.workspace.id, request.auth.userId, request.body.userId);
  response.status(204).send();
}

export async function patchMemberRole(request, response) {
  const member = await changeMemberRole(
    request.workspace.id,
    request.membership,
    request.params.userId,
    request.body.role,
  );
  response.json({ member });
}

export async function deleteMember(request, response) {
  await removeMember(request.workspace.id, request.membership, request.params.userId);
  response.status(204).send();
}

export async function getMemberTasksController(request, response) {
  const tasks = await getMemberTasks(request.workspace.id, request.params.userId);
  response.json({ tasks });
}

export async function getWorkspaceActivityController(request, response) {
  const activity = await getWorkspaceActivity(request.workspace.id, request.validatedQuery);
  response.json({ activity });
}

export async function getDashboardController(request, response) {
  const dashboard = await getDashboard(request.workspace.id, request.auth.userId);
  response.json(dashboard);
}

export async function getCalendarController(request, response) {
  const calendar = await getCalendar(
    request.workspace.id,
    request.auth.userId,
    request.validatedQuery,
  );
  response.json(calendar);
}

export async function getReportsController(request, response) {
  const reports = await getReports(
    request.workspace.id,
    request.auth.userId,
    request.validatedQuery,
  );
  response.json(reports);
}
