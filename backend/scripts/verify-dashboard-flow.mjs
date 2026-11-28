import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { io } from 'socket.io-client';
import { env } from '../src/config/env.js';
import { prisma } from '../src/config/database.js';
import { addDays, todayInTimezone } from '../src/lib/dates.js';
import { hashPassword } from '../src/lib/password.js';

assert.equal(
  env.EMAIL_PROVIDER,
  'disabled',
  'This smoke test requires development email delivery.',
);

const baseUrl = `${env.BACKEND_URL}/api/v1`;
const suffix = `${Date.now()}.${Math.random().toString(36).slice(2)}`;
const password = 'Phase9TestPass9';
const createdWorkspaceIds = [];
const createdEmails = [];
const openSockets = [];
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const today = todayInTimezone('UTC');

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
    getToken() {
      return token;
    },
  };
}

function emailFor(label) {
  return `phase9.${label}.${suffix}@example.com`;
}

// Seeded directly to stay inside the registration rate-limit budget; login
// still goes through the real API.
async function seedAndLogin(label, workspaceId) {
  const email = emailFor(label);
  createdEmails.push(email);
  const user = await prisma.user.create({
    data: {
      email,
      fullName: `Phase Nine ${label}`,
      passwordHash: await hashPassword(password),
      emailVerifiedAt: new Date(),
    },
  });
  if (workspaceId) {
    await prisma.workspaceMember.create({
      data: { workspaceId, userId: user.id, role: 'member' },
    });
  }
  const client = createClient();
  const loggedIn = await client.request('/auth/login', {
    method: 'POST',
    body: { email, password },
    useToken: false,
  });
  assert.equal(loggedIn.response.status, 200);
  client.setToken(loggedIn.data.accessToken);
  return { client, userId: user.id, email };
}

function connectSocket(token) {
  return new Promise((resolve, reject) => {
    const socket = io(env.BACKEND_URL, {
      auth: { token },
      transports: ['websocket'],
      reconnection: false,
    });
    socket.once('connect', () => resolve(socket));
    socket.once('connect_error', (error) => {
      socket.close();
      reject(error);
    });
  });
}

function waitForEvent(socket, event, ms = 10000) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      socket.off(event, handler);
      reject(new Error(`Timed out waiting for ${event}`));
    }, ms);
    function handler(payload) {
      clearTimeout(timer);
      resolve(payload);
    }
    socket.once(event, handler);
  });
}

const ids = (rows) => new Set(rows.map((row) => row.id));
const sameSet = (actual, expected) =>
  actual.size === expected.length && expected.every((id) => actual.has(id));

try {
  const alice = await seedAndLogin('alice');
  const workspaceResponse = await alice.client.request('/workspaces', {
    method: 'POST',
    body: { name: 'Planning Workspace' },
  });
  assert.equal(workspaceResponse.response.status, 201);
  const workspace = workspaceResponse.data.workspace;
  createdWorkspaceIds.push(workspace.id);
  const workspacePath = `/workspaces/${workspace.id}`;
  const bob = await seedAndLogin('bob', workspace.id);

  const projectAResponse = await alice.client.request(`${workspacePath}/projects`, {
    method: 'POST',
    body: { name: 'Alpha Project', dueDate: addDays(today, 5) },
  });
  assert.equal(projectAResponse.response.status, 201);
  const projectA = projectAResponse.data.project;
  const projectBResponse = await alice.client.request(`${workspacePath}/projects`, {
    method: 'POST',
    body: { name: 'Beta Project' },
  });
  const projectB = projectBResponse.data.project;
  const pathA = `${workspacePath}/projects/${projectA.id}`;
  const pathB = `${workspacePath}/projects/${projectB.id}`;
  const detailsA = await alice.client.request(pathA);
  const todo = detailsA.data.columns.find((column) => column.name === 'To Do');
  const done = detailsA.data.columns.find((column) => column.name === 'Done');

  async function createTask(title, extra = {}) {
    const result = await alice.client.request(`${pathA}/tasks`, {
      method: 'POST',
      body: { columnId: todo.id, title, ...extra },
    });
    assert.equal(result.response.status, 201);
    return result.data.task;
  }

  const t1 = await createTask('Overdue item', {
    assigneeId: bob.userId,
    dueDate: addDays(today, -1),
  });
  const t2 = await createTask('Due today', { assigneeId: alice.userId, dueDate: today });
  const t3 = await createTask('Urgent soon', { dueDate: addDays(today, 3), priority: 'urgent' });
  const t4 = await createTask('Medium soon', { dueDate: addDays(today, 3) });
  const t5 = await createTask('Finished item', { dueDate: addDays(today, 1) });
  const moved = await alice.client.request(`${pathA}/tasks/${t5.id}/move`, {
    method: 'POST',
    body: { columnId: done.id },
  });
  assert.equal(moved.response.status, 200);
  const t6 = await createTask('Archived item');
  const archived = await alice.client.request(`${pathA}/tasks/${t6.id}/archive`, {
    method: 'POST',
  });
  assert.equal(archived.response.status, 200);

  const m1Response = await alice.client.request(`${pathA}/milestones`, {
    method: 'POST',
    body: { title: 'Beta checkpoint', dueDate: addDays(today, 2) },
  });
  assert.equal(m1Response.response.status, 201);
  const m1 = m1Response.data.milestone;
  const m2Response = await alice.client.request(`${pathA}/milestones`, {
    method: 'POST',
    body: { title: 'Done checkpoint', dueDate: addDays(today, 1) },
  });
  const m2 = m2Response.data.milestone;
  const m2Completed = await alice.client.request(`${pathA}/milestones/${m2.id}`, {
    method: 'PATCH',
    body: { completed: true },
  });
  assert.equal(m2Completed.response.status, 200);
  assert.ok(m2Completed.data.milestone.completedAt);
  const m3Response = await alice.client.request(`${pathB}/milestones`, {
    method: 'POST',
    body: { title: 'Other project checkpoint', dueDate: today },
  });
  const m3 = m3Response.data.milestone;
  console.log('PASS planning setup with tasks, milestones, and project deadlines');

  const dashboard = await alice.client.request(`${workspacePath}/dashboard`);
  assert.equal(dashboard.response.status, 200);
  const dash = dashboard.data;
  assert.equal(dash.today, today);
  assert.deepEqual(dash.metrics, {
    totalProjects: 2,
    activeTasks: 4,
    completedTasks: 1,
    overdueTasks: 1,
    myOpenTasks: 1,
  });
  const alpha = dash.projects.find((project) => project.id === projectA.id);
  assert.equal(alpha.totalTasks, 5, 'archived tasks stay out of progress');
  assert.equal(alpha.doneTasks, 1);
  assert.equal(alpha.progressPercent, 20);
  assert.ok(
    sameSet(new Set(dash.upcomingDeadlines.map((item) => `${item.kind}:${item.id}`)), [
      `task:${t2.id}`,
      `milestone:${m3.id}`,
      `milestone:${m1.id}`,
      `task:${t3.id}`,
      `task:${t4.id}`,
      `project:${projectA.id}`,
    ]),
    'upcoming window holds open items due within 7 days',
  );
  assert.equal(dash.upcomingDeadlines[0].id, t2.id, 'upcoming list is date-ordered');
  assert.equal(dash.myTasks.length, 1);
  assert.equal(dash.myTasks[0].id, t2.id);
  assert.equal(dash.myTasks[0].projectName, 'Alpha Project');
  assert.deepEqual(dash.tasksByPriority, { urgent: 1, high: 0, medium: 3, low: 0 });
  assert.deepEqual(dash.tasksByStatus, { open: 4, done: 1, archived: 1 });
  const dashActions = dash.recentActivity.map((entry) => entry.action);
  assert.ok(dashActions.includes('task_created'));
  assert.ok(dashActions.includes('milestone_added'));
  assert.ok(dashActions.includes('milestone_completed'));
  console.log('PASS dashboard metrics, progress, deadlines, groupings, and activity');

  assert.deepEqual(dash.deltas.projects, { current: 2, previous: 0, percentChange: 100 });
  assert.deepEqual(dash.deltas.completed, { current: 1, previous: 0, percentChange: 100 });
  assert.deepEqual(dash.deltas.open, { current: 4, previous: 0, percentChange: 100 });
  assert.equal(dash.deltas.members.current, 2);
  assert.equal(dash.deltas.members.activeThisMonth, 1, 'only alice has activity so far');
  assert.deepEqual(
    dash.tasksByColumn.map((column) => [column.name, column.count]),
    [
      ['To Do', 4],
      ['In Progress', 0],
      ['Done', 1],
    ],
  );
  assert.deepEqual(
    dash.team.find((member) => member.userId === alice.userId),
    {
      userId: alice.userId,
      fullName: 'Phase Nine alice',
      role: 'owner',
      openTasks: 1,
      overdueTasks: 0,
    },
  );
  assert.deepEqual(
    dash.team.find((member) => member.userId === bob.userId),
    {
      userId: bob.userId,
      fullName: 'Phase Nine bob',
      role: 'member',
      openTasks: 1,
      overdueTasks: 1,
    },
  );
  assert.equal(dash.activityTrend.length, 7);
  assert.equal(dash.activityTrend.at(-1).date, today);
  assert.equal(dash.activityTrend.at(-1).created, 5, 'archived task stays out of the trend');
  assert.equal(dash.activityTrend.at(-1).completed, 1);
  assert.equal(dash.boardPreview.project.id, projectA.id, 'preview picks the busiest project');
  assert.deepEqual(
    dash.boardPreview.columns.map((column) => [column.name, column.count, column.tasks.length]),
    [
      ['To Do', 4, 4],
      ['In Progress', 0, 0],
      ['Done', 1, 1],
    ],
  );
  console.log('PASS dashboard deltas, donut split, team, trend, and board preview');

  const calendarPath = `${workspacePath}/calendar`;
  const range = `from=${addDays(today, -7)}&to=${addDays(today, 30)}`;
  const calendar = await alice.client.request(`${calendarPath}?${range}`);
  assert.equal(calendar.response.status, 200);
  assert.equal(calendar.data.today, today);
  assert.ok(sameSet(ids(calendar.data.tasks), [t1.id, t2.id, t3.id, t4.id]));
  assert.ok(sameSet(ids(calendar.data.milestones), [m1.id, m3.id]));
  assert.ok(sameSet(ids(calendar.data.projects), [projectA.id]));
  const withCompleted = await alice.client.request(
    `${calendarPath}?${range}&includeCompleted=true`,
  );
  assert.ok(sameSet(ids(withCompleted.data.tasks), [t1.id, t2.id, t3.id, t4.id, t5.id]));
  assert.ok(sameSet(ids(withCompleted.data.milestones), [m1.id, m2.id, m3.id]));
  const byProject = await alice.client.request(`${calendarPath}?${range}&projectId=${projectB.id}`);
  assert.equal(byProject.data.tasks.length, 0);
  assert.ok(sameSet(ids(byProject.data.milestones), [m3.id]));
  assert.equal(byProject.data.projects.length, 0, 'Beta has no deadline');
  const byAssignee = await alice.client.request(
    `${calendarPath}?${range}&assigneeId=${bob.userId}`,
  );
  assert.ok(sameSet(ids(byAssignee.data.tasks), [t1.id]));
  assert.equal(byAssignee.data.milestones.length, 0);
  assert.equal(byAssignee.data.projects.length, 0);
  const unassigned = await alice.client.request(`${calendarPath}?${range}&assigneeId=unassigned`);
  assert.ok(sameSet(ids(unassigned.data.tasks), [t3.id, t4.id]));
  console.log('PASS calendar range reads with completion, project, and assignee filters');

  const tooWide = await alice.client.request(
    `${calendarPath}?from=${today}&to=${addDays(today, 121)}`,
  );
  assert.equal(tooWide.response.status, 400);
  const reversed = await alice.client.request(
    `${calendarPath}?from=${today}&to=${addDays(today, -1)}`,
  );
  assert.equal(reversed.response.status, 400);
  const impossible = await alice.client.request(`${calendarPath}?from=2026-02-30&to=${today}`);
  assert.equal(impossible.response.status, 400);
  const missing = await alice.client.request(`${calendarPath}?to=${today}`);
  assert.equal(missing.response.status, 400);
  const foreign = await alice.client.request(`/workspaces/${randomUUID()}/calendar?${range}`);
  assert.equal(foreign.response.status, 404);
  console.log('PASS calendar validation and tenant isolation');

  const tzUpdate = await alice.client.request('/users/me', {
    method: 'PATCH',
    body: { timezone: 'Pacific/Kiritimati' },
  });
  assert.equal(tzUpdate.response.status, 200);
  const todayK = todayInTimezone('Pacific/Kiritimati');
  const t7 = await createTask('Due today in Kiritimati', { dueDate: todayK });
  const t8 = await createTask('Overdue in Kiritimati', { dueDate: addDays(todayK, -1) });
  const dashK = (await alice.client.request(`${workspacePath}/dashboard`)).data;
  assert.equal(dashK.today, todayK, 'dashboard today follows the saved time zone');
  const openDueDates = [t1, t2, t3, t4, t7, t8].map((task) => task.dueDate.slice(0, 10));
  const expectedOverdue = openDueDates.filter((date) => date < todayK).length;
  assert.equal(dashK.metrics.overdueTasks, expectedOverdue);
  assert.ok(!dashK.upcomingDeadlines.some((item) => item.id === t8.id));
  const tzRestore = await alice.client.request('/users/me', {
    method: 'PATCH',
    body: { timezone: 'UTC' },
  });
  assert.equal(tzRestore.response.status, 200);
  console.log('PASS time-zone-aware today and overdue boundaries');

  const bobMilestone = await bob.client.request(`${pathA}/milestones`, {
    method: 'POST',
    body: { title: 'Not allowed', dueDate: today },
  });
  assert.equal(bobMilestone.response.status, 403, 'non-managing members cannot add milestones');
  const bobList = await bob.client.request(`${pathA}/milestones`);
  assert.equal(bobList.response.status, 200, 'members can read milestones');
  const complete = await alice.client.request(`${pathA}/milestones/${m1.id}`, {
    method: 'PATCH',
    body: { completed: true },
  });
  assert.ok(complete.data.milestone.completedAt);
  const reopen = await alice.client.request(`${pathA}/milestones/${m1.id}`, {
    method: 'PATCH',
    body: { completed: false },
  });
  assert.equal(reopen.data.milestone.completedAt, null);
  const bobDelete = await bob.client.request(`${pathA}/milestones/${m1.id}`, { method: 'DELETE' });
  assert.equal(bobDelete.response.status, 403);
  const crossProject = await alice.client.request(`${pathA}/milestones/${m3.id}`, {
    method: 'PATCH',
    body: { title: 'Cross-project edit' },
  });
  assert.equal(crossProject.response.status, 404);
  const malformed = await alice.client.request(`${pathA}/milestones/not-a-uuid`, {
    method: 'PATCH',
    body: { title: 'Nope' },
  });
  assert.equal(malformed.response.status, 404);
  const deleted = await alice.client.request(`${pathA}/milestones/${m2.id}`, { method: 'DELETE' });
  assert.equal(deleted.response.status, 204);
  const afterDelete = await alice.client.request(`${pathA}/milestones`);
  assert.ok(!afterDelete.data.milestones.some((milestone) => milestone.id === m2.id));
  console.log('PASS milestone permissions, completion toggle, and isolation');

  const bobSocket = await connectSocket(bob.client.getToken());
  openSockets.push(bobSocket);
  bobSocket.emit('workspace:join', workspace.id);
  await sleep(400);
  const milestoneEvent = waitForEvent(bobSocket, 'milestone:added');
  const realtimeMilestone = await alice.client.request(`${pathA}/milestones`, {
    method: 'POST',
    body: { title: 'Realtime checkpoint', dueDate: today },
  });
  assert.equal(realtimeMilestone.response.status, 201);
  const payload = await milestoneEvent;
  assert.equal(payload.projectId, projectA.id);
  assert.equal(payload.milestone.title, 'Realtime checkpoint');
  console.log('PASS milestone socket events reach workspace members');

  console.log('Dashboard and calendar flow verified.');
} finally {
  for (const socket of openSockets) socket.disconnect();
  await prisma.workspace.deleteMany({ where: { id: { in: createdWorkspaceIds } } });
  await prisma.user.deleteMany({ where: { email: { in: createdEmails } } });
  await prisma.$disconnect();
  console.log('Temporary verification accounts and workspaces removed.');
}
