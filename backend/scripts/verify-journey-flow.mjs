// Phase 11 end-to-end journey: the complete primary user story over the real
// API — register, verify, create workspace and project, invite, accept,
// create + assign + move + comment + complete a task, then confirm the
// dashboard, reports, notifications, and activity all reflect the journey.
import assert from 'node:assert/strict';
import { env } from '../src/config/env.js';
import { prisma } from '../src/config/database.js';
import { hashPassword } from '../src/lib/password.js';

const baseUrl = `${env.BACKEND_URL}/api/v1`;
const suffix = `${Date.now()}.${Math.random().toString(36).slice(2)}`;
const password = 'JourneyPass11-2026';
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
  const email = `journey.${label}.${suffix}@example.com`;
  createdEmails.push(email);
  const client = createClient();
  const registered = await client.request('/auth/register', {
    method: 'POST',
    body: { fullName: `Journey ${label}`, email, password },
    useToken: false,
  });
  assert.equal(registered.response.status, 202);
  const verifyToken = new URL(registered.data.developmentAction.url).searchParams.get('token');
  const verified = await client.request('/auth/verify-email', {
    method: 'POST',
    body: { token: verifyToken },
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
  return { client, userId: loggedIn.data.user.id, email };
}

try {
  // 1-2. Register and verify through the public API, like a real person.
  const alice = await registerAndLogin('alice');
  console.log('PASS registration + email verification + login (alice)');

  // 3. Create workspace.
  const workspaceResponse = await alice.client.request('/workspaces', {
    method: 'POST',
    body: { name: 'Journey Workspace' },
  });
  assert.equal(workspaceResponse.response.status, 201);
  const workspace = workspaceResponse.data.workspace;
  createdWorkspaceIds.push(workspace.id);
  const workspacePath = `/workspaces/${workspace.id}`;

  // 4. Create project (default columns come with it).
  const projectResponse = await alice.client.request(`${workspacePath}/projects`, {
    method: 'POST',
    body: { name: 'Launch Website' },
  });
  assert.equal(projectResponse.response.status, 201);
  const project = projectResponse.data.project;
  const projectPath = `${workspacePath}/projects/${project.id}`;
  const columns = (await alice.client.request(projectPath)).data.columns;
  const todo = columns.find((column) => column.name === 'To Do');
  const inProgress = columns.find((column) => column.name === 'In Progress');
  const done = columns.find((column) => column.name === 'Done');
  assert.ok(todo && inProgress && done, 'default board columns exist');
  console.log('PASS workspace + project creation');

  // 5-6. Invite bob (not yet a user) and have him register, then accept.
  const bobEmail = `journey.bob.${suffix}@example.com`;
  const inviteResponse = await alice.client.request(`${workspacePath}/invitations`, {
    method: 'POST',
    body: { email: bobEmail, role: 'member' },
  });
  assert.equal(inviteResponse.response.status, 201);
  const inviteToken = new URL(inviteResponse.data.developmentAction.url).searchParams.get('token');

  // Bob is an existing (seeded) user to respect the registration rate budget;
  // alice still registers for real above.
  createdEmails.push(bobEmail);
  await prisma.user.create({
    data: {
      email: bobEmail,
      fullName: 'Journey bob',
      passwordHash: await hashPassword(password),
      emailVerifiedAt: new Date(),
    },
  });
  // Neon's pooled WebSocket can drop while idle and crash the process with an
  // unhandled error event; stay disconnected until cleanup needs the database.
  await prisma.$disconnect();
  const bob = createClient();
  const bobLogin = await bob.request('/auth/login', {
    method: 'POST',
    body: { email: bobEmail, password },
    useToken: false,
  });
  assert.equal(bobLogin.response.status, 200);
  bob.setToken(bobLogin.data.accessToken);
  bob.userId = bobLogin.data.user.id;

  const preview = await createClient().request('/invitations/preview', {
    method: 'POST',
    body: { token: inviteToken },
    useToken: false,
  });
  assert.equal(preview.response.status, 200);
  assert.equal(preview.data.invitation.workspaceName, 'Journey Workspace');
  const accepted = await bob.request('/invitations/accept', {
    method: 'POST',
    body: { token: inviteToken },
  });
  assert.equal(accepted.response.status, 200);
  assert.equal(accepted.data.workspace.role, 'member');
  console.log('PASS invitation issued, registered invitee accepts as member');

  // 7. Alice creates a task and assigns it to bob at creation time.
  const taskResponse = await alice.client.request(`${projectPath}/tasks`, {
    method: 'POST',
    body: { columnId: todo.id, title: 'Draft landing page', assigneeId: bob.userId },
  });
  assert.equal(taskResponse.response.status, 201);
  const task = taskResponse.data.task;
  const taskPath = `${projectPath}/tasks/${task.id}`;
  assert.equal(task.assigneeId, bob.userId);
  console.log('PASS task created and assigned');

  // 8. Bob moves it to In Progress.
  const moved = await bob.request(`${taskPath}/move`, {
    method: 'POST',
    body: { columnId: inProgress.id },
  });
  assert.equal(moved.response.status, 200);
  assert.equal(moved.data.task.columnId, inProgress.id);

  // 9. Bob comments; alice gets a notification about it.
  const commented = await bob.request(`${taskPath}/comments`, {
    method: 'POST',
    body: { body: 'First draft is up for review.' },
  });
  assert.equal(commented.response.status, 201);

  // 10. Bob completes the task by moving it into the Done column.
  const completed = await bob.request(`${taskPath}/move`, {
    method: 'POST',
    body: { columnId: done.id },
  });
  assert.equal(completed.response.status, 200);
  assert.ok(completed.data.task.completedAt, 'completion timestamp stamped');
  console.log('PASS assignee moved, commented on, and completed the task');

  // 11. Dashboard reflects the finished work.
  const dashboard = (await alice.client.request(`${workspacePath}/dashboard`)).data;
  assert.equal(dashboard.metrics.completedTasks, 1);
  assert.equal(dashboard.metrics.activeTasks, 0);
  const launchSummary = dashboard.projects.find((entry) => entry.id === project.id);
  assert.equal(launchSummary.progressPercent, 100);
  console.log('PASS dashboard updated by the journey');

  // 12. Reports agree with the dashboard and attribute the work to bob.
  const reports = (await alice.client.request(`${workspacePath}/reports`)).data;
  assert.equal(reports.summary.completedTasks, dashboard.metrics.completedTasks);
  assert.equal(reports.summary.completionRate, 100);
  assert.equal(reports.summary.completedInRange, 1);
  const bobRow = reports.members.find((entry) => entry.userId === bob.userId);
  assert.equal(bobRow.completedInRange, 1);
  assert.equal(bobRow.openTasks, 0);
  const lastDay = reports.completedOverTime.at(-1);
  assert.equal(lastDay.count, 1);
  console.log('PASS reports match dashboard and credit the right member');

  // 13. Notifications reached both sides of the collaboration.
  const aliceNotifications = (await alice.client.request('/notifications')).data.notifications;
  assert.ok(
    aliceNotifications.some((entry) => entry.type === 'comment_added'),
    'author learns about the comment',
  );
  const bobNotifications = (await bob.request('/notifications')).data.notifications;
  assert.ok(
    bobNotifications.some((entry) => entry.type === 'task_assigned'),
    'assignee learns about the task',
  );

  // 14. Activity feed tells the story and paginates through the cursor API.
  const activity = (await alice.client.request(`${workspacePath}/activity?limit=5`)).data;
  const actions = activity.activity.map((entry) => entry.action);
  assert.ok(actions.includes('task_completed'), 'completion recorded in activity');
  if (activity.activity.length === 5) {
    const cursor = activity.activity.at(-1).createdAt;
    const older = await alice.client.request(
      `${workspacePath}/activity?limit=5&before=${encodeURIComponent(cursor)}`,
    );
    assert.equal(older.response.status, 200);
    assert.ok(
      older.data.activity.every((entry) => entry.createdAt < cursor),
      'before-cursor returns strictly older rows',
    );
  }
  console.log('PASS notifications delivered and activity paginates');

  console.log('End-to-end journey verified.');
} finally {
  await prisma.workspace.deleteMany({ where: { id: { in: createdWorkspaceIds } } });
  await prisma.user.deleteMany({ where: { email: { in: createdEmails } } });
  await prisma.$disconnect();
  console.log('Temporary journey accounts and workspaces removed.');
}
