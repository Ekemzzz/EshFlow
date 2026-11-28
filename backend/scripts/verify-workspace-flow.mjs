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
const password = 'Phase3TestPass9';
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
  const email = `phase3.${label}.${suffix}@example.com`;
  createdEmails.push(email);
  const client = createClient();
  const registered = await client.request('/auth/register', {
    method: 'POST',
    body: { fullName: `Phase Three ${label}`, email, password },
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

  const unauthenticated = await createClient().request('/workspaces');
  assert.equal(unauthenticated.response.status, 401);

  const aliceWorkspace = await alice.client.request('/workspaces', {
    method: 'POST',
    body: { name: 'Alice Workspace' },
  });
  assert.equal(aliceWorkspace.response.status, 201);
  assert.equal(aliceWorkspace.data.workspace.role, 'owner');
  const workspaceOne = aliceWorkspace.data.workspace;
  createdWorkspaceIds.push(workspaceOne.id);

  const bobWorkspace = await bob.client.request('/workspaces', {
    method: 'POST',
    body: { name: 'Bob Workspace', slug: workspaceOne.slug },
  });
  assert.equal(bobWorkspace.response.status, 201);
  assert.notEqual(bobWorkspace.data.workspace.slug, workspaceOne.slug);
  const workspaceTwo = bobWorkspace.data.workspace;
  createdWorkspaceIds.push(workspaceTwo.id);
  console.log('PASS workspace creation, automatic ownership, and slug collision handling');

  const aliceList = await alice.client.request('/workspaces');
  assert.deepEqual(
    aliceList.data.workspaces.map((workspace) => workspace.id),
    [workspaceOne.id],
  );
  const bobList = await bob.client.request('/workspaces');
  assert.deepEqual(
    bobList.data.workspaces.map((workspace) => workspace.id),
    [workspaceTwo.id],
  );
  console.log('PASS workspace listing is scoped to memberships');

  for (const [method, body] of [
    ['GET', undefined],
    ['PATCH', { name: 'Hijacked' }],
    ['POST', { userId: bob.userId }],
  ]) {
    const path =
      method === 'POST'
        ? `/workspaces/${workspaceOne.id}/transfer-ownership`
        : `/workspaces/${workspaceOne.id}`;
    const intrusion = await bob.client.request(path, { method, body });
    assert.equal(intrusion.response.status, 404);
  }
  const malformed = await alice.client.request('/workspaces/not-a-uuid');
  assert.equal(malformed.response.status, 404);
  console.log('PASS cross-workspace access prevention');

  const updated = await alice.client.request(`/workspaces/${workspaceOne.id}`, {
    method: 'PATCH',
    body: { name: 'Alice Renamed', slug: `${workspaceOne.slug}-renamed` },
  });
  assert.equal(updated.response.status, 200);
  assert.equal(updated.data.workspace.name, 'Alice Renamed');
  console.log('PASS workspace settings update');

  // Invitations arrive in a later phase; seed a membership directly to exercise roles.
  await prisma.workspaceMember.create({
    data: { workspaceId: workspaceOne.id, userId: bob.userId, role: 'member' },
  });

  const memberPatch = await bob.client.request(`/workspaces/${workspaceOne.id}`, {
    method: 'PATCH',
    body: { name: 'Member Edit' },
  });
  assert.equal(memberPatch.response.status, 403);
  const memberTransfer = await bob.client.request(
    `/workspaces/${workspaceOne.id}/transfer-ownership`,
    { method: 'POST', body: { userId: alice.userId } },
  );
  assert.equal(memberTransfer.response.status, 403);
  console.log('PASS role middleware blocks members from managing');

  const strangerTransfer = await alice.client.request(
    `/workspaces/${workspaceOne.id}/transfer-ownership`,
    { method: 'POST', body: { userId: randomUUID() } },
  );
  assert.equal(strangerTransfer.response.status, 404);
  const selfTransfer = await alice.client.request(
    `/workspaces/${workspaceOne.id}/transfer-ownership`,
    { method: 'POST', body: { userId: alice.userId } },
  );
  assert.equal(selfTransfer.response.status, 400);

  const transferred = await alice.client.request(
    `/workspaces/${workspaceOne.id}/transfer-ownership`,
    { method: 'POST', body: { userId: bob.userId } },
  );
  assert.equal(transferred.response.status, 204);
  const bobDetails = await bob.client.request(`/workspaces/${workspaceOne.id}`);
  const aliceDetails = await alice.client.request(`/workspaces/${workspaceOne.id}`);
  assert.equal(bobDetails.data.workspace.role, 'owner');
  assert.equal(aliceDetails.data.workspace.role, 'admin');
  console.log('PASS ownership transfer rules');

  const adminPatch = await alice.client.request(`/workspaces/${workspaceOne.id}`, {
    method: 'PATCH',
    body: { name: 'Admin Edit Works' },
  });
  assert.equal(adminPatch.response.status, 200);
  const adminTransfer = await alice.client.request(
    `/workspaces/${workspaceOne.id}/transfer-ownership`,
    { method: 'POST', body: { userId: alice.userId } },
  );
  assert.equal(adminTransfer.response.status, 403);
  console.log('PASS admin can manage settings but cannot transfer ownership');

  console.log('Workspace flow verified.');
} finally {
  await prisma.workspace.deleteMany({ where: { id: { in: createdWorkspaceIds } } });
  await prisma.user.deleteMany({ where: { email: { in: createdEmails } } });
  await prisma.$disconnect();
  console.log('Temporary verification accounts and workspaces removed.');
}
