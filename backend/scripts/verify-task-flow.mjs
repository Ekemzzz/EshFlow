import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { env } from '../src/config/env.js';
import { prisma } from '../src/config/database.js';

assert.equal(
  env.EMAIL_PROVIDER,
  'disabled',
  'This smoke test requires development email delivery.',
);

const baseUrl = `${env.BACKEND_URL}/api/v1`;
const suffix = `${Date.now()}.${Math.random().toString(36).slice(2)}`;
const password = 'Phase5TestPass9';
const createdWorkspaceIds = [];
const createdEmails = [];

function createClient() {
  let cookie = '';
  let token = '';
  async function request(path, { method = 'GET', body, useToken = true } = {}) {
    const response = await fetch(`${baseUrl}${path}`, {
      method,
      headers: {
        Origin: env.FRONTEND_URL,
        Accept: 'application/json',
        ...(body ? { 'Content-Type': 'application/json' } : {}),
        ...(useToken && token ? { Authorization: `Bearer ${token}` } : {}),
        ...(cookie ? { Cookie: cookie } : {}),
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
    const setCookie = response.headers
      .getSetCookie()
      .find((value) => value.startsWith('eshflow_refresh='));
    if (setCookie) cookie = setCookie.split(';')[0];
    const data = response.status === 204 ? null : await response.json();
    return { response, data };
  }
  return {
    request,
    setToken(value) {
      token = value;
    },
  };
}

async function registerAndLogin(label) {
  const email = `phase5.${label}.${suffix}@example.com`;
  createdEmails.push(email);
  const client = createClient();
  const registered = await client.request('/auth/register', {
    method: 'POST',
    body: { fullName: `Phase Five ${label}`, email, password },
    useToken: false,
  });
  assert.equal(registered.response.status, 202);
  const token = new URL(registered.data.developmentAction.url).searchParams.get('token');
  const verified = await client.request('/auth/verify-email', {
    method: 'POST',
    body: { token },
    useToken: false,
  });
  assert.equal(verified.response.status, 200);
  const loggedIn = await client.request('/auth/login', {
    method: 'POST',
    body: { email, password },
    useToken: false,
  });
  assert.equal(loggedIn.response.status, 200);
  client.setToken(loggedIn.data.accessToken);
  return { client, userId: loggedIn.data.user.id };
}

try {
  const alice = await registerAndLogin('alice');
  const bob = await registerAndLogin('bob');

  const workspaceResponse = await alice.client.request('/workspaces', {
    method: 'POST',
    body: { name: 'Task Flow Workspace' },
  });
  assert.equal(workspaceResponse.response.status, 201);
  const workspace = workspaceResponse.data.workspace;
  createdWorkspaceIds.push(workspace.id);

  const projectResponse = await alice.client.request(`/workspaces/${workspace.id}/projects`, {
    method: 'POST',
    body: { name: 'Task Board' },
  });
  assert.equal(projectResponse.response.status, 201);
  const project = projectResponse.data.project;
  const tasksPath = `/workspaces/${workspace.id}/projects/${project.id}/tasks`;
  const projectDetails = await alice.client.request(
    `/workspaces/${workspace.id}/projects/${project.id}`,
  );
  const columns = projectDetails.data.columns;
  const todo = columns.find((column) => column.name === 'To Do');
  const inProgress = columns.find((column) => column.name === 'In Progress');
  const done = columns.find((column) => column.isDone);

  const unauthenticated = await createClient().request(tasksPath);
  assert.equal(unauthenticated.response.status, 401);

  const first = await alice.client.request(tasksPath, {
    method: 'POST',
    body: {
      columnId: todo.id,
      title: 'Draft copy',
      priority: 'high',
      dueDate: '2026-12-01',
    },
  });
  assert.equal(first.response.status, 201);
  const taskOne = first.data.task;
  assert.equal(taskOne.position, 0);
  assert.equal(taskOne.priority, 'high');
  const second = await alice.client.request(tasksPath, {
    method: 'POST',
    body: { columnId: todo.id, title: 'Pick palette' },
  });
  assert.equal(second.response.status, 201);
  assert.equal(second.data.task.position, 1);
  console.log('PASS task creation with sequential board positions');

  const badColumn = await alice.client.request(tasksPath, {
    method: 'POST',
    body: { columnId: randomUUID(), title: 'Bad column' },
  });
  assert.equal(badColumn.response.status, 400);
  assert.equal(badColumn.data.error.code, 'COLUMN_NOT_IN_PROJECT');
  const otherProject = await alice.client.request(`/workspaces/${workspace.id}/projects`, {
    method: 'POST',
    body: { name: 'Other Project' },
  });
  const otherDetails = await alice.client.request(
    `/workspaces/${workspace.id}/projects/${otherProject.data.project.id}`,
  );
  const foreignColumn = await alice.client.request(tasksPath, {
    method: 'POST',
    body: { columnId: otherDetails.data.columns[0].id, title: 'Foreign column' },
  });
  assert.equal(foreignColumn.response.status, 400);
  const foreignAssignee = await alice.client.request(tasksPath, {
    method: 'POST',
    body: { columnId: todo.id, title: 'Bad assignee', assigneeId: bob.userId },
  });
  assert.equal(foreignAssignee.response.status, 400);
  assert.equal(foreignAssignee.data.error.code, 'ASSIGNEE_NOT_IN_WORKSPACE');
  console.log('PASS column and assignee validation');

  const details = await alice.client.request(`${tasksPath}/${taskOne.id}`);
  assert.equal(details.response.status, 200);
  assert.equal(details.data.columnName, 'To Do');
  assert.equal(details.data.activity[0].action, 'task_created');
  const edited = await alice.client.request(`${tasksPath}/${taskOne.id}`, {
    method: 'PATCH',
    body: { title: 'Draft copy v2', priority: 'urgent' },
  });
  assert.equal(edited.response.status, 200);
  assert.equal(edited.data.task.title, 'Draft copy v2');
  console.log('PASS task details and editing with activity records');

  // Invitations arrive in a later phase; seed a membership directly to exercise roles.
  await prisma.workspaceMember.create({
    data: { workspaceId: workspace.id, userId: bob.userId, role: 'member' },
  });

  const assigned = await alice.client.request(`${tasksPath}/${taskOne.id}`, {
    method: 'PATCH',
    body: { assigneeId: bob.userId },
  });
  assert.equal(assigned.response.status, 200);
  const reassigned = await alice.client.request(`${tasksPath}/${taskOne.id}`, {
    method: 'PATCH',
    body: { assigneeId: alice.userId },
  });
  assert.equal(reassigned.response.status, 200);
  const unassigned = await alice.client.request(`${tasksPath}/${taskOne.id}`, {
    method: 'PATCH',
    body: { assigneeId: null },
  });
  assert.equal(unassigned.response.status, 200);
  assert.equal(unassigned.data.task.assigneeId, null);
  const moved = await alice.client.request(`${tasksPath}/${taskOne.id}`, {
    method: 'PATCH',
    body: { columnId: done.id },
  });
  assert.equal(moved.response.status, 200);
  const afterMove = await alice.client.request(`${tasksPath}/${taskOne.id}`);
  const actions = afterMove.data.activity.map((entry) => entry.action);
  for (const expected of ['task_assigned', 'task_reassigned', 'task_unassigned', 'task_moved']) {
    assert.ok(actions.includes(expected), `missing activity ${expected}`);
  }
  const progressAfterMove = await alice.client.request(
    `/workspaces/${workspace.id}/projects/${project.id}`,
  );
  assert.equal(progressAfterMove.data.project.doneTasks, 1);
  assert.equal(progressAfterMove.data.project.progressPercent, 50);
  console.log('PASS assignment, reassignment, column moves, and progress updates');

  const third = await alice.client.request(tasksPath, {
    method: 'POST',
    body: {
      columnId: inProgress.id,
      title: 'Ship beta',
      priority: 'urgent',
      assigneeId: bob.userId,
    },
  });
  assert.equal(third.response.status, 201);
  const taskThree = third.data.task;
  const byPriority = await alice.client.request(`${tasksPath}?priority=urgent`);
  assert.deepEqual(
    byPriority.data.tasks.map((task) => task.id).sort(),
    [taskOne.id, taskThree.id].sort(),
  );
  const byAssignee = await alice.client.request(`${tasksPath}?assigneeId=${bob.userId}`);
  assert.deepEqual(
    byAssignee.data.tasks.map((task) => task.id),
    [taskThree.id],
  );
  const unassignedOnly = await alice.client.request(`${tasksPath}?assigneeId=unassigned`);
  assert.ok(unassignedOnly.data.tasks.every((task) => task.assigneeId === null));
  const searched = await alice.client.request(`${tasksPath}?search=palette`);
  assert.equal(searched.data.tasks.length, 1);
  const byColumn = await alice.client.request(`${tasksPath}?columnId=${inProgress.id}`);
  assert.deepEqual(
    byColumn.data.tasks.map((task) => task.id),
    [taskThree.id],
  );
  const sorted = await alice.client.request(`${tasksPath}?sort=priority`);
  assert.equal(sorted.data.tasks[0].priority, 'urgent');
  console.log('PASS task filtering and sorting');

  const secondTaskId = second.data.task.id;
  const memberForeign = await bob.client.request(`${tasksPath}/${secondTaskId}`, {
    method: 'PATCH',
    body: { title: 'Not mine' },
  });
  assert.equal(memberForeign.response.status, 403);
  const memberAssigned = await bob.client.request(`${tasksPath}/${taskThree.id}`, {
    method: 'PATCH',
    body: { title: 'Ship beta (assignee edit)' },
  });
  assert.equal(memberAssigned.response.status, 200);
  const bobTask = await bob.client.request(tasksPath, {
    method: 'POST',
    body: { columnId: todo.id, title: 'Bob own task' },
  });
  assert.equal(bobTask.response.status, 201);
  const bobTaskId = bobTask.data.task.id;
  const archived = await bob.client.request(`${tasksPath}/${bobTaskId}/archive`, {
    method: 'POST',
  });
  assert.equal(archived.response.status, 200);
  assert.ok(archived.data.task.archivedAt);
  const doubleArchive = await bob.client.request(`${tasksPath}/${bobTaskId}/archive`, {
    method: 'POST',
  });
  assert.equal(doubleArchive.response.status, 409);
  const restored = await bob.client.request(`${tasksPath}/${bobTaskId}/restore`, {
    method: 'POST',
  });
  assert.equal(restored.response.status, 200);
  const doubleRestore = await bob.client.request(`${tasksPath}/${bobTaskId}/restore`, {
    method: 'POST',
  });
  assert.equal(doubleRestore.response.status, 409);
  console.log('PASS task permissions and archive/restore lifecycle');

  const crossProject = await bob.client.request(
    `/workspaces/${workspace.id}/projects/${otherProject.data.project.id}/tasks/${taskOne.id}`,
  );
  assert.equal(crossProject.response.status, 404);
  const crossWorkspace = await bob.client.request(
    `/workspaces/${randomUUID()}/projects/${project.id}/tasks`,
  );
  assert.equal(crossWorkspace.response.status, 404);
  const malformed = await alice.client.request(`${tasksPath}/not-a-uuid`);
  assert.equal(malformed.response.status, 404);
  console.log('PASS cross-project and cross-workspace task isolation');

  await prisma.workspaceMember.updateMany({
    where: { workspaceId: workspace.id, userId: bob.userId },
    data: { role: 'viewer' },
  });
  const viewerCreate = await bob.client.request(tasksPath, {
    method: 'POST',
    body: { columnId: todo.id, title: 'Viewer fails' },
  });
  assert.equal(viewerCreate.response.status, 403);
  const viewerAssigned = await bob.client.request(`${tasksPath}/${taskThree.id}`, {
    method: 'PATCH',
    body: { title: 'Viewer cannot edit even assigned tasks' },
  });
  assert.equal(viewerAssigned.response.status, 403);
  const archiveDone = await alice.client.request(`${tasksPath}/${taskOne.id}/archive`, {
    method: 'POST',
  });
  assert.equal(archiveDone.response.status, 200);
  const finalProgress = await alice.client.request(
    `/workspaces/${workspace.id}/projects/${project.id}`,
  );
  assert.equal(finalProgress.data.project.totalTasks, 3);
  assert.equal(finalProgress.data.project.doneTasks, 0);
  console.log('PASS viewer restrictions and archived tasks excluded from progress');

  console.log('Task flow verified.');
} finally {
  await prisma.workspace.deleteMany({ where: { id: { in: createdWorkspaceIds } } });
  await prisma.user.deleteMany({ where: { email: { in: createdEmails } } });
  await prisma.$disconnect();
  console.log('Temporary verification accounts and workspaces removed.');
}
