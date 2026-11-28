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
const password = 'Phase6TestPass9';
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
  const email = `phase6.${label}.${suffix}@example.com`;
  createdEmails.push(email);
  const client = createClient();
  const registered = await client.request('/auth/register', {
    method: 'POST',
    body: { fullName: `Phase Six ${label}`, email, password },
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

// Every column must hold dense positions 0..n-1 with no duplicates or gaps.
function assertDenseOrdering(tasks) {
  const byColumn = new Map();
  for (const task of tasks) {
    if (!byColumn.has(task.columnId)) byColumn.set(task.columnId, []);
    byColumn.get(task.columnId).push(task);
  }
  for (const columnTasks of byColumn.values()) {
    const positions = columnTasks.map((task) => task.position).sort((a, b) => a - b);
    assert.deepEqual(
      positions,
      columnTasks.map((_, index) => index),
      'column ordering must stay dense after movements',
    );
  }
}

try {
  const alice = await registerAndLogin('alice');
  const bob = await registerAndLogin('bob');

  const workspaceResponse = await alice.client.request('/workspaces', {
    method: 'POST',
    body: { name: 'Board Flow Workspace' },
  });
  assert.equal(workspaceResponse.response.status, 201);
  const workspace = workspaceResponse.data.workspace;
  createdWorkspaceIds.push(workspace.id);

  const projectResponse = await alice.client.request(`/workspaces/${workspace.id}/projects`, {
    method: 'POST',
    body: { name: 'Kanban Board' },
  });
  assert.equal(projectResponse.response.status, 201);
  const project = projectResponse.data.project;
  const tasksPath = `/workspaces/${workspace.id}/projects/${project.id}/tasks`;
  const projectPath = `/workspaces/${workspace.id}/projects/${project.id}`;
  const projectDetails = await alice.client.request(projectPath);
  const columns = projectDetails.data.columns;
  const todo = columns.find((column) => column.name === 'To Do');
  const inProgress = columns.find((column) => column.name === 'In Progress');
  const done = columns.find((column) => column.isDone);

  // Invitations arrive in a later phase; seed a membership directly to exercise roles.
  await prisma.workspaceMember.create({
    data: { workspaceId: workspace.id, userId: bob.userId, role: 'member' },
  });

  const move = (client, taskId, body) =>
    client.request(`${tasksPath}/${taskId}/move`, { method: 'POST', body });
  const columnTasks = async (columnId) => {
    const listed = await alice.client.request(`${tasksPath}?columnId=${columnId}&sort=position`);
    assert.equal(listed.response.status, 200);
    return listed.data.tasks;
  };

  const created = [];
  for (const title of ['Task A', 'Task B', 'Task C']) {
    const result = await alice.client.request(tasksPath, {
      method: 'POST',
      body: { columnId: todo.id, title },
    });
    assert.equal(result.response.status, 201);
    created.push(result.data.task);
  }
  const [taskA, taskB, taskC] = created;
  assert.deepEqual(
    created.map((task) => task.position),
    [0, 1, 2],
  );
  console.log('PASS tasks created with sequential board positions');

  const reordered = await move(alice.client, taskC.id, { columnId: todo.id, position: 0 });
  assert.equal(reordered.response.status, 200);
  assert.equal(reordered.data.task.position, 0);
  const todoAfterReorder = await columnTasks(todo.id);
  assert.deepEqual(
    todoAfterReorder.map((task) => task.id),
    [taskC.id, taskA.id, taskB.id],
  );
  assertDenseOrdering(todoAfterReorder);
  console.log('PASS reordering within a column keeps dense positions');

  const completed = await move(alice.client, taskA.id, { columnId: done.id, position: 0 });
  assert.equal(completed.response.status, 200);
  assert.ok(completed.data.task.completedAt, 'entering done must stamp completedAt');
  const stampA = completed.data.task.completedAt;
  const detailsA = await alice.client.request(`${tasksPath}/${taskA.id}`);
  const actionsA = detailsA.data.activity.map((entry) => entry.action);
  assert.ok(actionsA.includes('task_moved'));
  assert.ok(actionsA.includes('task_completed'));
  const progress = await alice.client.request(projectPath);
  assert.equal(progress.data.project.doneTasks, 1);
  assert.equal(progress.data.project.progressPercent, 33);
  assertDenseOrdering(await columnTasks(todo.id));
  console.log('PASS cross-column move stamps completion, records activity, updates progress');

  const secondDone = await move(alice.client, taskB.id, { columnId: done.id, position: 0 });
  assert.equal(secondDone.response.status, 200);
  const doneOrder = await columnTasks(done.id);
  assert.deepEqual(
    doneOrder.map((task) => task.id),
    [taskB.id, taskA.id],
  );
  const unchangedA = await alice.client.request(`${tasksPath}/${taskA.id}`);
  assert.equal(unchangedA.data.task.completedAt, stampA, 'existing completion stamp must survive');
  console.log('PASS inserting into done shifts order without touching other stamps');

  const reopened = await move(alice.client, taskA.id, { columnId: todo.id });
  assert.equal(reopened.response.status, 200);
  assert.equal(reopened.data.task.completedAt, null, 'leaving done must clear completedAt');
  assert.equal(reopened.data.task.position, 1, 'omitted position appends to the column');
  const reopenedDetails = await alice.client.request(`${tasksPath}/${taskA.id}`);
  assert.ok(reopenedDetails.data.activity.map((entry) => entry.action).includes('task_reopened'));
  assertDenseOrdering(await columnTasks(done.id));
  console.log('PASS reopening clears completion and appends to the target column');

  const badColumn = await move(alice.client, taskA.id, {
    columnId: randomUUID(),
    position: 0,
  });
  assert.equal(badColumn.response.status, 400);
  assert.equal(badColumn.data.error.code, 'COLUMN_NOT_IN_PROJECT');
  const badPosition = await move(alice.client, taskA.id, { columnId: todo.id, position: 99 });
  assert.equal(badPosition.response.status, 400);
  assert.equal(badPosition.data.error.code, 'TASK_POSITION_INVALID');
  const noOp = await move(alice.client, taskA.id, { columnId: todo.id, position: 1 });
  assert.equal(noOp.response.status, 200);
  assert.equal(noOp.data.task.position, 1);
  console.log('PASS move validation and same-spot no-op');

  const patched = await alice.client.request(`${tasksPath}/${taskA.id}`, {
    method: 'PATCH',
    body: { title: 'Task A v2', columnId: inProgress.id },
  });
  assert.equal(patched.response.status, 200);
  assert.equal(patched.data.task.title, 'Task A v2');
  assert.equal(patched.data.task.columnId, inProgress.id);
  assert.equal(patched.data.task.position, 0);
  assert.equal(patched.data.task.completedAt, null);
  console.log('PASS PATCH column edits route through the movement engine');

  const memberForeign = await move(bob.client, taskC.id, { columnId: inProgress.id });
  assert.equal(memberForeign.response.status, 403);
  const assignedC = await alice.client.request(`${tasksPath}/${taskC.id}`, {
    method: 'PATCH',
    body: { assigneeId: bob.userId },
  });
  assert.equal(assignedC.response.status, 200);
  const memberAssigned = await move(bob.client, taskC.id, {
    columnId: inProgress.id,
    position: 1,
  });
  assert.equal(memberAssigned.response.status, 200);
  assert.deepEqual(
    (await columnTasks(inProgress.id)).map((task) => task.id),
    [taskA.id, taskC.id],
  );
  console.log('PASS move permissions follow creator-or-assignee rules');

  const archived = await alice.client.request(`${tasksPath}/${taskB.id}/archive`, {
    method: 'POST',
  });
  assert.equal(archived.response.status, 200);
  assert.equal(archived.data.task.position, -1, 'archived tasks leave the ordering');
  const moveArchived = await move(alice.client, taskB.id, { columnId: todo.id, position: 0 });
  assert.equal(moveArchived.response.status, 400);
  assert.equal(moveArchived.data.error.code, 'TASK_ARCHIVED');
  const restored = await alice.client.request(`${tasksPath}/${taskB.id}/restore`, {
    method: 'POST',
  });
  assert.equal(restored.response.status, 200);
  assert.equal(restored.data.task.position, 0, 'restoring appends to the column');
  assert.ok(restored.data.task.completedAt, 'restore keeps the done-column stamp');
  console.log('PASS archive removes ordering; restore appends');

  // Two users drag the same task at once: one may win with 200, the loser must
  // get a clean 409 (or a serialized 200) — never a corrupted board.
  const [raceOne, raceTwo] = await Promise.all([
    move(alice.client, taskC.id, { columnId: done.id, position: 0 }),
    move(bob.client, taskC.id, { columnId: todo.id, position: 0 }),
  ]);
  const raceStatuses = [raceOne.response.status, raceTwo.response.status];
  assert.ok(raceStatuses.includes(200), 'at least one concurrent move must succeed');
  for (const result of [raceOne, raceTwo]) {
    assert.ok([200, 409].includes(result.response.status));
    if (result.response.status === 409) {
      assert.equal(result.data.error.code, 'TASK_MOVE_CONFLICT');
    }
  }
  console.log(`PASS concurrent moves resolve cleanly (${raceStatuses.join(' + ')})`);

  // Fresh fetch stands in for a browser refresh: ordering and completion must persist.
  const refreshed = await alice.client.request(`${tasksPath}?sort=position`);
  assert.equal(refreshed.response.status, 200);
  assertDenseOrdering(refreshed.data.tasks);
  for (const task of refreshed.data.tasks) {
    if (task.columnId === done.id) {
      assert.ok(task.completedAt, 'done tasks keep their completion stamp after refresh');
    } else {
      assert.equal(task.completedAt, null, 'non-done tasks must not carry a stamp');
    }
  }
  console.log('PASS ordering and completion state persist on a fresh fetch');

  console.log('Board flow verified.');
} finally {
  await prisma.workspace.deleteMany({ where: { id: { in: createdWorkspaceIds } } });
  await prisma.user.deleteMany({ where: { email: { in: createdEmails } } });
  await prisma.$disconnect();
  console.log('Temporary verification accounts and workspaces removed.');
}
