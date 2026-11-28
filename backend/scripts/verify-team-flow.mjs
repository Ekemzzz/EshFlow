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
const password = 'Phase7TestPass9';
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

function emailFor(label) {
  return `phase7.${label}.${suffix}@example.com`;
}

async function registerAndLogin(label) {
  const email = emailFor(label);
  createdEmails.push(email);
  const client = createClient();
  const registered = await client.request('/auth/register', {
    method: 'POST',
    body: { fullName: `Phase Seven ${label}`, email, password },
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
  return { client, userId: loggedIn.data.user.id, email };
}

function tokenFromInvitation(result) {
  assert.ok(result.data.developmentAction?.url, 'expected a development invitation link');
  return new URL(result.data.developmentAction.url).searchParams.get('token');
}

try {
  const alice = await registerAndLogin('alice');
  const workspaceResponse = await alice.client.request('/workspaces', {
    method: 'POST',
    body: { name: 'Team Flow Workspace' },
  });
  assert.equal(workspaceResponse.response.status, 201);
  const workspace = workspaceResponse.data.workspace;
  createdWorkspaceIds.push(workspace.id);
  const workspacePath = `/workspaces/${workspace.id}`;
  const invitationsPath = `${workspacePath}/invitations`;

  const inviteBob = await alice.client.request(invitationsPath, {
    method: 'POST',
    body: { email: emailFor('bob'), role: 'member' },
  });
  assert.equal(inviteBob.response.status, 201);
  assert.equal(inviteBob.data.invitation.status, 'pending');
  const bobToken = tokenFromInvitation(inviteBob);
  const duplicate = await alice.client.request(invitationsPath, {
    method: 'POST',
    body: { email: emailFor('bob') },
  });
  assert.equal(duplicate.response.status, 409);
  assert.equal(duplicate.data.error.code, 'INVITATION_ALREADY_PENDING');
  const existingMember = await alice.client.request(invitationsPath, {
    method: 'POST',
    body: { email: alice.email },
  });
  assert.equal(existingMember.response.status, 409);
  assert.equal(existingMember.data.error.code, 'MEMBER_ALREADY_EXISTS');
  const ownerRole = await alice.client.request(invitationsPath, {
    method: 'POST',
    body: { email: emailFor('nobody'), role: 'owner' },
  });
  assert.equal(ownerRole.response.status, 400);
  console.log('PASS invitation creation with duplicate and role guards');

  // Bob is a brand-new user: register through the normal flow, then accept.
  const bob = await registerAndLogin('bob');
  const preview = await createClient().request('/invitations/preview', {
    method: 'POST',
    body: { token: bobToken },
    useToken: false,
  });
  assert.equal(preview.response.status, 200);
  assert.equal(preview.data.invitation.workspaceName, 'Team Flow Workspace');
  assert.equal(preview.data.invitation.email, bob.email);
  const wrongUser = await alice.client.request('/invitations/accept', {
    method: 'POST',
    body: { token: bobToken },
  });
  assert.equal(wrongUser.response.status, 403);
  assert.equal(wrongUser.data.error.code, 'INVITATION_EMAIL_MISMATCH');
  const accepted = await bob.client.request('/invitations/accept', {
    method: 'POST',
    body: { token: bobToken },
  });
  assert.equal(accepted.response.status, 200);
  assert.equal(accepted.data.workspace.role, 'member');
  const reuse = await bob.client.request('/invitations/accept', {
    method: 'POST',
    body: { token: bobToken },
  });
  assert.equal(reuse.response.status, 400);
  assert.equal(reuse.data.error.code, 'INVITATION_ALREADY_ACCEPTED');
  const afterJoin = await alice.client.request(workspacePath);
  assert.equal(afterJoin.data.members.length, 2, 'no duplicate membership');
  console.log('PASS new-user acceptance is email-bound and single-use');

  // Carol already has an account before the invitation arrives.
  const carol = await registerAndLogin('carol');
  const inviteCarol = await alice.client.request(invitationsPath, {
    method: 'POST',
    body: { email: carol.email, role: 'viewer' },
  });
  assert.equal(inviteCarol.response.status, 201);
  const carolAccepted = await carol.client.request('/invitations/accept', {
    method: 'POST',
    body: { token: tokenFromInvitation(inviteCarol) },
  });
  assert.equal(carolAccepted.response.status, 200);
  assert.equal(carolAccepted.data.workspace.role, 'viewer');
  const viewerInvite = await carol.client.request(invitationsPath, {
    method: 'POST',
    body: { email: emailFor('nobody') },
  });
  assert.equal(viewerInvite.response.status, 403);
  const viewerList = await carol.client.request(invitationsPath);
  assert.equal(viewerList.response.status, 403);
  const viewerRoleChange = await carol.client.request(`${workspacePath}/members/${bob.userId}`, {
    method: 'PATCH',
    body: { role: 'admin' },
  });
  assert.equal(viewerRoleChange.response.status, 403);
  console.log('PASS existing-user invitations and viewer restrictions');

  const promoteBob = await alice.client.request(`${workspacePath}/members/${bob.userId}`, {
    method: 'PATCH',
    body: { role: 'admin' },
  });
  assert.equal(promoteBob.response.status, 200);
  assert.equal(promoteBob.data.member.role, 'admin');
  const adminGrantsAdmin = await bob.client.request(`${workspacePath}/members/${carol.userId}`, {
    method: 'PATCH',
    body: { role: 'admin' },
  });
  assert.equal(adminGrantsAdmin.response.status, 403);
  const adminGrantsMember = await bob.client.request(`${workspacePath}/members/${carol.userId}`, {
    method: 'PATCH',
    body: { role: 'member' },
  });
  assert.equal(adminGrantsMember.response.status, 200);
  const demoteOwner = await bob.client.request(`${workspacePath}/members/${alice.userId}`, {
    method: 'PATCH',
    body: { role: 'admin' },
  });
  assert.equal(demoteOwner.response.status, 400);
  assert.equal(demoteOwner.data.error.code, 'OWNER_PROTECTED');
  const selfRole = await alice.client.request(`${workspacePath}/members/${alice.userId}`, {
    method: 'PATCH',
    body: { role: 'admin' },
  });
  assert.equal(selfRole.response.status, 400);
  assert.equal(selfRole.data.error.code, 'MEMBER_ROLE_SELF');
  console.log('PASS role changes with admin boundary and final-owner protection');

  const projectResponse = await alice.client.request(`${workspacePath}/projects`, {
    method: 'POST',
    body: { name: 'Team Project' },
  });
  assert.equal(projectResponse.response.status, 201);
  const project = projectResponse.data.project;
  const projectDetails = await alice.client.request(`${workspacePath}/projects/${project.id}`);
  const todo = projectDetails.data.columns.find((column) => column.name === 'To Do');
  const taskResponse = await alice.client.request(`${workspacePath}/projects/${project.id}/tasks`, {
    method: 'POST',
    body: { columnId: todo.id, title: 'Bob workload', assigneeId: bob.userId },
  });
  assert.equal(taskResponse.response.status, 201);
  const task = taskResponse.data.task;
  const withCounts = await alice.client.request(workspacePath);
  const bobRow = withCounts.data.members.find((member) => member.userId === bob.userId);
  assert.equal(bobRow.activeTaskCount, 1);
  const bobTasks = await alice.client.request(`${workspacePath}/members/${bob.userId}/tasks`);
  assert.equal(bobTasks.response.status, 200);
  assert.equal(bobTasks.data.tasks.length, 1);
  assert.equal(bobTasks.data.tasks[0].projectName, 'Team Project');
  console.log('PASS member workload counts and task lists');

  const removeOwner = await bob.client.request(`${workspacePath}/members/${alice.userId}`, {
    method: 'DELETE',
  });
  assert.equal(removeOwner.response.status, 400);
  assert.equal(removeOwner.data.error.code, 'OWNER_PROTECTED');
  const removeSelf = await alice.client.request(`${workspacePath}/members/${alice.userId}`, {
    method: 'DELETE',
  });
  assert.equal(removeSelf.response.status, 400);
  assert.equal(removeSelf.data.error.code, 'MEMBER_REMOVE_SELF');
  const removeCarol = await bob.client.request(`${workspacePath}/members/${carol.userId}`, {
    method: 'DELETE',
  });
  assert.equal(removeCarol.response.status, 204);
  const carolAfter = await carol.client.request(workspacePath);
  assert.equal(carolAfter.response.status, 404);
  const removeBob = await alice.client.request(`${workspacePath}/members/${bob.userId}`, {
    method: 'DELETE',
  });
  assert.equal(removeBob.response.status, 204);
  const unassigned = await alice.client.request(
    `${workspacePath}/projects/${project.id}/tasks/${task.id}`,
  );
  assert.equal(unassigned.data.task.assigneeId, null, 'removed member tasks become unassigned');
  console.log('PASS member removal keeps the owner and unassigns tasks');

  const inviteDave = await alice.client.request(invitationsPath, {
    method: 'POST',
    body: { email: emailFor('dave') },
  });
  assert.equal(inviteDave.response.status, 201);
  const daveToken = tokenFromInvitation(inviteDave);
  const cancelled = await alice.client.request(
    `${invitationsPath}/${inviteDave.data.invitation.id}`,
    { method: 'DELETE' },
  );
  assert.equal(cancelled.response.status, 204);
  const cancelledPreview = await createClient().request('/invitations/preview', {
    method: 'POST',
    body: { token: daveToken },
    useToken: false,
  });
  assert.equal(cancelledPreview.response.status, 400);
  assert.equal(cancelledPreview.data.error.code, 'INVITATION_CANCELLED');

  const inviteEve = await alice.client.request(invitationsPath, {
    method: 'POST',
    body: { email: emailFor('eve') },
  });
  assert.equal(inviteEve.response.status, 201);
  const oldToken = tokenFromInvitation(inviteEve);
  const resent = await alice.client.request(
    `${invitationsPath}/${inviteEve.data.invitation.id}/resend`,
    { method: 'POST' },
  );
  assert.equal(resent.response.status, 200);
  const newToken = tokenFromInvitation(resent);
  assert.notEqual(newToken, oldToken, 'resend must rotate the token');
  const oldPreview = await createClient().request('/invitations/preview', {
    method: 'POST',
    body: { token: oldToken },
    useToken: false,
  });
  assert.equal(oldPreview.response.status, 400);
  assert.equal(oldPreview.data.error.code, 'INVITATION_INVALID');
  const eve = await registerAndLogin('eve');
  const eveAccepted = await eve.client.request('/invitations/accept', {
    method: 'POST',
    body: { token: newToken },
  });
  assert.equal(eveAccepted.response.status, 200);
  const pendingAfter = await alice.client.request(invitationsPath);
  assert.equal(
    pendingAfter.data.invitations.length,
    0,
    'accepted/cancelled invites leave the list',
  );
  console.log('PASS invitation cancellation and resend with token rotation');

  const removedList = await bob.client.request(invitationsPath);
  assert.equal(removedList.response.status, 404);
  const foreignWorkspace = await alice.client.request(`/workspaces/${randomUUID()}/invitations`);
  assert.equal(foreignWorkspace.response.status, 404);
  const malformed = await alice.client.request(`${invitationsPath}/not-a-uuid/resend`, {
    method: 'POST',
  });
  assert.equal(malformed.response.status, 404);
  console.log('PASS invitation isolation and malformed ids');

  console.log('Team flow verified.');
} finally {
  await prisma.workspace.deleteMany({ where: { id: { in: createdWorkspaceIds } } });
  await prisma.user.deleteMany({ where: { email: { in: createdEmails } } });
  await prisma.$disconnect();
  console.log('Temporary verification accounts and workspaces removed.');
}
