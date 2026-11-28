import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { env } from '../src/config/env.js';
import { prisma } from '../src/config/database.js';
import { addDays, todayInTimezone } from '../src/lib/dates.js';
import { hashPassword } from '../src/lib/password.js';

const baseUrl = `${env.BACKEND_URL}/api/v1`;
const suffix = `${Date.now()}.${Math.random().toString(36).slice(2)}`;
const password = 'Phase10TestPass10';
const createdWorkspaceIds = [];
const createdEmails = [];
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
  };
}

// Both accounts are seeded directly to stay clear of the registration
// rate-limit budget; login still goes through the real API.
async function seedAndLogin(label, workspaceId) {
  const email = `phase10.${label}.${suffix}@example.com`;
  createdEmails.push(email);
  const user = await prisma.user.create({
    data: {
      email,
      fullName: `Phase Ten ${label}`,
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

try {
  const alice = await seedAndLogin('alice');
  const workspaceResponse = await alice.client.request('/workspaces', {
    method: 'POST',
    body: { name: 'Reports Workspace' },
  });
  assert.equal(workspaceResponse.response.status, 201);
  const workspace = workspaceResponse.data.workspace;
  createdWorkspaceIds.push(workspace.id);
  const workspacePath = `/workspaces/${workspace.id}`;
  const bob = await seedAndLogin('bob', workspace.id);
  // Neon's pooled WebSocket can drop while idle and crash the process with an
  // unhandled error event; stay disconnected until cleanup needs the database.
  await prisma.$disconnect();

  const projectA = (
    await alice.client.request(`${workspacePath}/projects`, {
      method: 'POST',
      body: { name: 'Alpha Project', dueDate: addDays(today, 5) },
    })
  ).data.project;
  const projectB = (
    await alice.client.request(`${workspacePath}/projects`, {
      method: 'POST',
      body: { name: 'Beta Project' },
    })
  ).data.project;
  const pathA = `${workspacePath}/projects/${projectA.id}`;
  const pathB = `${workspacePath}/projects/${projectB.id}`;
  const columnsA = (await alice.client.request(pathA)).data.columns;
  const columnsB = (await alice.client.request(pathB)).data.columns;
  const todoA = columnsA.find((column) => column.name === 'To Do');
  const doneA = columnsA.find((column) => column.name === 'Done');
  const todoB = columnsB.find((column) => column.name === 'To Do');
  const doneB = columnsB.find((column) => column.name === 'Done');

  async function createTask(path, columnId, title, extra = {}) {
    const result = await alice.client.request(`${path}/tasks`, {
      method: 'POST',
      body: { columnId, title, ...extra },
    });
    assert.equal(result.response.status, 201);
    return result.data.task;
  }
  async function completeTask(path, task, doneColumn) {
    const moved = await alice.client.request(`${path}/tasks/${task.id}/move`, {
      method: 'POST',
      body: { columnId: doneColumn.id },
    });
    assert.equal(moved.response.status, 200);
  }

  const t1 = await createTask(pathA, todoA.id, 'Overdue high', {
    assigneeId: bob.userId,
    dueDate: addDays(today, -1),
    priority: 'high',
  });
  const t2 = await createTask(pathA, todoA.id, 'Due today', {
    assigneeId: alice.userId,
    dueDate: today,
  });
  const t3 = await createTask(pathA, todoA.id, 'Urgent soon', {
    dueDate: addDays(today, 3),
    priority: 'urgent',
  });
  const t4 = await createTask(pathA, todoA.id, 'Low soon', {
    dueDate: addDays(today, 3),
    priority: 'low',
  });
  const t5 = await createTask(pathA, todoA.id, 'Alice finished', {
    assigneeId: alice.userId,
    dueDate: addDays(today, 1),
  });
  await completeTask(pathA, t5, doneA);
  const t6 = await createTask(pathA, todoA.id, 'Bob finished', { assigneeId: bob.userId });
  await completeTask(pathA, t6, doneA);
  const t7 = await createTask(pathA, todoA.id, 'Archived item');
  const archived = await alice.client.request(`${pathA}/tasks/${t7.id}/archive`, {
    method: 'POST',
  });
  assert.equal(archived.response.status, 200);
  const t8 = await createTask(pathB, todoB.id, 'Beta open', { assigneeId: bob.userId });
  const t9 = await createTask(pathB, todoB.id, 'Beta finished', { assigneeId: alice.userId });
  await completeTask(pathB, t9, doneB);
  console.log('PASS reports setup with mixed priorities, assignees, and completions');

  const reportsPath = `${workspacePath}/reports`;
  const reports = await alice.client.request(reportsPath);
  assert.equal(reports.response.status, 200);
  const report = reports.data;
  assert.equal(report.today, today);
  assert.equal(report.range.to, today);
  assert.equal(report.range.from, addDays(today, -29));
  assert.deepEqual(report.summary, {
    totalTasks: 8,
    openTasks: 5,
    completedTasks: 3,
    overdueTasks: 1,
    unassignedOpenTasks: 2,
    completionRate: 38,
    completedInRange: 3,
  });
  assert.deepEqual(
    report.byColumn.map((column) => [column.name, column.count]),
    [
      ['To Do', 5],
      ['Done', 3],
    ],
  );
  assert.deepEqual(report.byPriority, { urgent: 1, high: 1, medium: 2, low: 1 });
  assert.equal(report.completedOverTime.length, 30);
  assert.equal(report.completedOverTime.at(-1).date, today);
  assert.equal(report.completedOverTime.at(-1).count, 3);
  assert.equal(
    report.completedOverTime.reduce((sum, bucket) => sum + bucket.count, 0),
    3,
  );
  const aliceStats = report.members.find((member) => member.userId === alice.userId);
  const bobStats = report.members.find((member) => member.userId === bob.userId);
  assert.deepEqual(aliceStats, {
    userId: alice.userId,
    fullName: 'Phase Ten alice',
    completedInRange: 2,
    openTasks: 1,
    overdueTasks: 0,
  });
  assert.deepEqual(bobStats, {
    userId: bob.userId,
    fullName: 'Phase Ten bob',
    completedInRange: 1,
    openTasks: 2,
    overdueTasks: 1,
  });
  assert.equal(report.members[0].userId, alice.userId, 'members sort by completions');
  const alpha = report.projects.find((project) => project.id === projectA.id);
  const beta = report.projects.find((project) => project.id === projectB.id);
  assert.deepEqual(alpha, {
    id: projectA.id,
    name: 'Alpha Project',
    dueDate: `${addDays(today, 5)}T00:00:00.000Z`,
    totalTasks: 6,
    doneTasks: 2,
    overdueTasks: 1,
    openTasks: 4,
    completionRate: 33,
  });
  assert.equal(beta.totalTasks, 2);
  assert.equal(beta.doneTasks, 1);
  assert.equal(beta.completionRate, 50);
  assert.equal(beta.overdueTasks, 0);
  console.log('PASS summary, column/priority splits, trends, member and project stats');

  const dashboard = (await alice.client.request(`${workspacePath}/dashboard`)).data;
  assert.equal(dashboard.metrics.completedTasks, report.summary.completedTasks);
  assert.equal(dashboard.metrics.overdueTasks, report.summary.overdueTasks);
  assert.equal(dashboard.metrics.activeTasks, report.summary.openTasks);
  console.log('PASS reports agree with the dashboard on shared rules');

  const byProject = (await alice.client.request(`${reportsPath}?projectId=${projectA.id}`)).data;
  assert.equal(byProject.summary.totalTasks, 6);
  assert.equal(byProject.summary.completedTasks, 2);
  assert.equal(byProject.summary.completedInRange, 2);
  assert.equal(byProject.summary.overdueTasks, 1);
  assert.deepEqual(byProject.byPriority, { urgent: 1, high: 1, medium: 1, low: 1 });
  assert.equal(byProject.projects.length, 1);
  assert.equal(byProject.members.find((member) => member.userId === bob.userId).openTasks, 1);
  const future = (
    await alice.client.request(`${reportsPath}?from=${addDays(today, 1)}&to=${addDays(today, 5)}`)
  ).data;
  assert.equal(future.summary.completedInRange, 0);
  assert.equal(future.summary.totalTasks, 8, 'snapshot metrics ignore the trend range');
  assert.equal(future.completedOverTime.length, 5);
  assert.ok(future.completedOverTime.every((bucket) => bucket.count === 0));
  const singleDay = (await alice.client.request(`${reportsPath}?from=${today}&to=${today}`)).data;
  assert.equal(singleDay.summary.completedInRange, 3);
  assert.equal(singleDay.completedOverTime.length, 1);
  console.log('PASS project filter and date-range semantics');

  const reversed = await alice.client.request(
    `${reportsPath}?from=${today}&to=${addDays(today, -1)}`,
  );
  assert.equal(reversed.response.status, 400);
  const tooWide = await alice.client.request(
    `${reportsPath}?from=${today}&to=${addDays(today, 367)}`,
  );
  assert.equal(tooWide.response.status, 400);
  const impossible = await alice.client.request(`${reportsPath}?from=2026-02-30&to=${today}`);
  assert.equal(impossible.response.status, 400);
  const badProject = await alice.client.request(`${reportsPath}?projectId=nope`);
  assert.equal(badProject.response.status, 400);
  const foreign = await alice.client.request(`/workspaces/${randomUUID()}/reports`);
  assert.equal(foreign.response.status, 404);
  const bobView = await bob.client.request(reportsPath);
  assert.equal(bobView.response.status, 200, 'members can read reports');
  assert.equal(bobView.data.summary.totalTasks, 8);
  console.log('PASS reports validation, tenant isolation, and member access');

  const tzUpdate = await alice.client.request('/users/me', {
    method: 'PATCH',
    body: { timezone: 'Pacific/Kiritimati' },
  });
  assert.equal(tzUpdate.response.status, 200);
  const todayK = todayInTimezone('Pacific/Kiritimati');
  const t10 = await createTask(pathA, todoA.id, 'Overdue in Kiritimati', {
    dueDate: addDays(todayK, -1),
  });
  const reportsK = (await alice.client.request(reportsPath)).data;
  assert.equal(reportsK.today, todayK);
  const openDueDates = [t1, t2, t3, t4, t8, t10].map((task) => task.dueDate?.slice(0, 10));
  const expectedOverdue = openDueDates.filter((date) => date && date < todayK).length;
  assert.equal(reportsK.summary.overdueTasks, expectedOverdue);
  const tzRestore = await alice.client.request('/users/me', {
    method: 'PATCH',
    body: { timezone: 'UTC' },
  });
  assert.equal(tzRestore.response.status, 200);
  console.log('PASS time-zone-aware overdue boundary in reports');

  console.log('Reports and analytics flow verified.');
} finally {
  await prisma.workspace.deleteMany({ where: { id: { in: createdWorkspaceIds } } });
  await prisma.user.deleteMany({ where: { email: { in: createdEmails } } });
  await prisma.$disconnect();
  console.log('Temporary verification accounts and workspaces removed.');
}
