import assert from 'node:assert/strict';
import { env } from '../src/config/env.js';
import { prisma } from '../src/config/database.js';

assert.equal(
  env.EMAIL_PROVIDER,
  'disabled',
  'This smoke test requires development email delivery.',
);

const baseUrl = `${env.BACKEND_URL}/api/v1`;
const suffix = `${Date.now()}.${Math.random().toString(36).slice(2)}`;
const password = 'Phase4TestPass9';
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
  const email = `phase4.${label}.${suffix}@example.com`;
  createdEmails.push(email);
  const client = createClient();
  const registered = await client.request('/auth/register', {
    method: 'POST',
    body: { fullName: `Phase Four ${label}`, email, password },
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

  const aliceWorkspace = await alice.client.request('/workspaces', {
    method: 'POST',
    body: { name: 'Alice Project Workspace' },
  });
  assert.equal(aliceWorkspace.response.status, 201);
  const workspaceOne = aliceWorkspace.data.workspace;
  createdWorkspaceIds.push(workspaceOne.id);
  const projectsPath = `/workspaces/${workspaceOne.id}/projects`;

  const unauthenticated = await createClient().request(projectsPath);
  assert.equal(unauthenticated.response.status, 401);

  const created = await alice.client.request(projectsPath, {
    method: 'POST',
    body: {
      name: 'Website Redesign',
      description: 'Refresh the marketing site',
      dueDate: '2026-12-01',
    },
  });
  assert.equal(created.response.status, 201);
  const website = created.data.project;
  assert.equal(website.totalTasks, 0);
  assert.equal(website.progressPercent, 0);

  const details = await alice.client.request(`${projectsPath}/${website.id}`);
  assert.equal(details.response.status, 200);
  assert.deepEqual(
    details.data.columns.map((column) => column.name),
    ['To Do', 'In Progress', 'Done'],
  );
  assert.equal(details.data.columns[2].isDone, true);
  assert.equal(details.data.activity[0].action, 'project_created');
  console.log('PASS project creation with default board columns and activity record');

  const second = await alice.client.request(projectsPath, {
    method: 'POST',
    body: { name: 'Mobile App' },
  });
  assert.equal(second.response.status, 201);
  const activeList = await alice.client.request(`${projectsPath}?status=active`);
  assert.equal(activeList.data.projects.length, 2);
  const searched = await alice.client.request(`${projectsPath}?search=website`);
  assert.deepEqual(
    searched.data.projects.map((project) => project.id),
    [website.id],
  );
  const archivedList = await alice.client.request(`${projectsPath}?status=archived`);
  assert.equal(archivedList.data.projects.length, 0);
  console.log('PASS project listing, search, and status filtering');

  const bobWorkspace = await bob.client.request('/workspaces', {
    method: 'POST',
    body: { name: 'Bob Project Workspace' },
  });
  assert.equal(bobWorkspace.response.status, 201);
  const workspaceTwo = bobWorkspace.data.workspace;
  createdWorkspaceIds.push(workspaceTwo.id);

  const foreignList = await bob.client.request(projectsPath);
  assert.equal(foreignList.response.status, 404);
  const foreignDetails = await bob.client.request(
    `/workspaces/${workspaceTwo.id}/projects/${website.id}`,
  );
  assert.equal(foreignDetails.response.status, 404);
  const foreignPatch = await bob.client.request(
    `/workspaces/${workspaceTwo.id}/projects/${website.id}`,
    { method: 'PATCH', body: { name: 'Hijacked' } },
  );
  assert.equal(foreignPatch.response.status, 404);
  const malformed = await alice.client.request(`${projectsPath}/not-a-uuid`);
  assert.equal(malformed.response.status, 404);
  console.log('PASS cross-workspace project access prevention');

  const updated = await alice.client.request(`${projectsPath}/${website.id}`, {
    method: 'PATCH',
    body: { name: 'Website Redesign v2', dueDate: null },
  });
  assert.equal(updated.response.status, 200);
  assert.equal(updated.data.project.name, 'Website Redesign v2');
  assert.equal(updated.data.project.dueDate, null);
  const afterUpdate = await alice.client.request(`${projectsPath}/${website.id}`);
  assert.ok(afterUpdate.data.activity.some((entry) => entry.action === 'project_updated'));
  console.log('PASS project editing with activity record');

  // Invitations arrive in a later phase; seed a membership directly to exercise roles.
  await prisma.workspaceMember.create({
    data: { workspaceId: workspaceOne.id, userId: bob.userId, role: 'member' },
  });

  const bobProject = await bob.client.request(projectsPath, {
    method: 'POST',
    body: { name: 'Bob Board' },
  });
  assert.equal(bobProject.response.status, 201);
  const bobOwn = bobProject.data.project;

  const memberForeignPatch = await bob.client.request(`${projectsPath}/${website.id}`, {
    method: 'PATCH',
    body: { name: 'Member Edit' },
  });
  assert.equal(memberForeignPatch.response.status, 403);
  const memberOwnPatch = await bob.client.request(`${projectsPath}/${bobOwn.id}`, {
    method: 'PATCH',
    body: { name: 'Bob Board Renamed' },
  });
  assert.equal(memberOwnPatch.response.status, 200);
  const ownerForeignPatch = await alice.client.request(`${projectsPath}/${bobOwn.id}`, {
    method: 'PATCH',
    body: { description: 'Owner can manage any project' },
  });
  assert.equal(ownerForeignPatch.response.status, 200);
  console.log('PASS project ownership and role permission checks');

  const archived = await alice.client.request(`${projectsPath}/${website.id}/archive`, {
    method: 'POST',
  });
  assert.equal(archived.response.status, 200);
  assert.ok(archived.data.project.archivedAt);
  const activeAfter = await alice.client.request(`${projectsPath}?status=active`);
  assert.ok(!activeAfter.data.projects.some((project) => project.id === website.id));
  const archivedAfter = await alice.client.request(`${projectsPath}?status=archived`);
  assert.ok(archivedAfter.data.projects.some((project) => project.id === website.id));
  const doubleArchive = await alice.client.request(`${projectsPath}/${website.id}/archive`, {
    method: 'POST',
  });
  assert.equal(doubleArchive.response.status, 409);
  const restored = await alice.client.request(`${projectsPath}/${website.id}/restore`, {
    method: 'POST',
  });
  assert.equal(restored.response.status, 200);
  assert.equal(restored.data.project.archivedAt, null);
  const doubleRestore = await alice.client.request(`${projectsPath}/${website.id}/restore`, {
    method: 'POST',
  });
  assert.equal(doubleRestore.response.status, 409);
  console.log('PASS archive and restore lifecycle');

  // Tasks CRUD arrives in Phase 5; seed tasks directly to exercise progress math.
  const columns = (await alice.client.request(`${projectsPath}/${website.id}`)).data.columns;
  const todoColumn = columns.find((column) => column.name === 'To Do');
  const doneColumn = columns.find((column) => column.isDone);
  await prisma.task.createMany({
    data: [
      {
        projectId: website.id,
        columnId: todoColumn.id,
        title: 'Draft copy',
        position: 0,
        createdById: alice.userId,
      },
      {
        projectId: website.id,
        columnId: doneColumn.id,
        title: 'Pick palette',
        position: 0,
        createdById: alice.userId,
      },
    ],
  });
  const withTasks = await alice.client.request(`${projectsPath}/${website.id}`);
  assert.equal(withTasks.data.project.totalTasks, 2);
  assert.equal(withTasks.data.project.doneTasks, 1);
  assert.equal(withTasks.data.project.progressPercent, 50);
  const todoCount = withTasks.data.columns.find((column) => column.id === todoColumn.id).taskCount;
  const doneCount = withTasks.data.columns.find((column) => column.id === doneColumn.id).taskCount;
  assert.equal(todoCount, 1);
  assert.equal(doneCount, 1);
  console.log('PASS progress calculation and per-column task counts');

  await prisma.workspaceMember.updateMany({
    where: { workspaceId: workspaceOne.id, userId: bob.userId },
    data: { role: 'viewer' },
  });
  const viewerCreate = await bob.client.request(projectsPath, {
    method: 'POST',
    body: { name: 'Viewer Should Fail' },
  });
  assert.equal(viewerCreate.response.status, 403);
  console.log('PASS viewers cannot create projects');

  console.log('Project flow verified.');
} finally {
  await prisma.workspace.deleteMany({ where: { id: { in: createdWorkspaceIds } } });
  await prisma.user.deleteMany({ where: { email: { in: createdEmails } } });
  await prisma.$disconnect();
  console.log('Temporary verification accounts and workspaces removed.');
}
