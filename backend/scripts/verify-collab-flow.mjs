import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { io } from 'socket.io-client';
import { env } from '../src/config/env.js';
import { prisma } from '../src/config/database.js';
import { runDeadlineReminderSweep } from '../src/services/notification.service.js';

assert.equal(
  env.EMAIL_PROVIDER,
  'disabled',
  'This smoke test requires development email delivery.',
);

const baseUrl = `${env.BACKEND_URL}/api/v1`;
const suffix = `${Date.now()}.${Math.random().toString(36).slice(2)}`;
const password = 'Phase8TestPass9';
const createdWorkspaceIds = [];
const createdEmails = [];
const openSockets = [];
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function createClient() {
  let cookie = '';
  let token = '';
  function headers(extra = {}, useToken = true) {
    return {
      Origin: env.FRONTEND_URL,
      ...(useToken && token ? { Authorization: `Bearer ${token}` } : {}),
      ...(cookie ? { Cookie: cookie } : {}),
      ...extra,
    };
  }
  function captureCookie(response) {
    const setCookie = response.headers
      .getSetCookie()
      .find((value) => value.startsWith('eshflow_refresh='));
    if (setCookie) cookie = setCookie.split(';')[0];
  }
  async function request(path, { method = 'GET', body, useToken = true } = {}) {
    const response = await fetch(`${baseUrl}${path}`, {
      method,
      headers: headers(
        {
          Accept: 'application/json',
          ...(body ? { 'Content-Type': 'application/json' } : {}),
        },
        useToken,
      ),
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
    captureCookie(response);
    const data = response.status === 204 ? null : await response.json();
    return { response, data };
  }
  // Raw variant for multipart uploads and binary downloads: the body is sent
  // untouched so fetch can set the multipart boundary itself.
  async function raw(path, { method = 'GET', body } = {}) {
    const response = await fetch(`${baseUrl}${path}`, {
      method,
      headers: headers(),
      ...(body ? { body } : {}),
    });
    captureCookie(response);
    return response;
  }
  return {
    request,
    raw,
    setToken(value) {
      token = value;
    },
    getToken() {
      return token;
    },
  };
}

function emailFor(label) {
  return `phase8.${label}.${suffix}@example.com`;
}

async function registerAndLogin(label) {
  const email = emailFor(label);
  createdEmails.push(email);
  const client = createClient();
  const registered = await client.request('/auth/register', {
    method: 'POST',
    body: { fullName: `Phase Eight ${label}`, email, password },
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

function expectSilence(socket, event, ms) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      socket.off(event, handler);
      resolve();
    }, ms);
    function handler() {
      clearTimeout(timer);
      reject(new Error(`Unexpected ${event} received`));
    }
    socket.once(event, handler);
  });
}

function uploadBody(bytes, fileName, mimeType) {
  const form = new FormData();
  form.append('file', new Blob([bytes], { type: mimeType }), fileName);
  return form;
}

const pngBytes = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64',
);

try {
  const alice = await registerAndLogin('alice');
  const workspaceResponse = await alice.client.request('/workspaces', {
    method: 'POST',
    body: { name: 'Collab Workspace' },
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
  const inviteCarol = await alice.client.request(invitationsPath, {
    method: 'POST',
    body: { email: emailFor('carol'), role: 'viewer' },
  });
  assert.equal(inviteCarol.response.status, 201);
  const bob = await registerAndLogin('bob');
  const carol = await registerAndLogin('carol');
  for (const [user, invite] of [
    [bob, inviteBob],
    [carol, inviteCarol],
  ]) {
    const accepted = await user.client.request('/invitations/accept', {
      method: 'POST',
      body: { token: tokenFromInvitation(invite) },
    });
    assert.equal(accepted.response.status, 200);
  }
  console.log('PASS workspace setup with member and viewer roles');

  const projectResponse = await alice.client.request(`${workspacePath}/projects`, {
    method: 'POST',
    body: { name: 'Collab Project' },
  });
  assert.equal(projectResponse.response.status, 201);
  const project = projectResponse.data.project;
  const projectPath = `${workspacePath}/projects/${project.id}`;
  const projectDetails = await alice.client.request(projectPath);
  const todo = projectDetails.data.columns.find((column) => column.name === 'To Do');
  const taskResponse = await alice.client.request(`${projectPath}/tasks`, {
    method: 'POST',
    body: { columnId: todo.id, title: 'Discuss me', assigneeId: bob.userId },
  });
  assert.equal(taskResponse.response.status, 201);
  const task1 = taskResponse.data.task;
  const task1Path = `${projectPath}/tasks/${task1.id}`;
  const bobNotifications = await bob.client.request('/notifications');
  assert.equal(bobNotifications.response.status, 200);
  assert.ok(
    bobNotifications.data.notifications.some(
      (notification) => notification.type === 'task_assigned' && notification.taskId === task1.id,
    ),
    'assignee receives a task_assigned notification',
  );
  console.log('PASS assignment notification');

  const mentionBody = `Working on it @${alice.email}`;
  const bobComment = await bob.client.request(`${task1Path}/comments`, {
    method: 'POST',
    body: { body: mentionBody },
  });
  assert.equal(bobComment.response.status, 201);
  const comment = bobComment.data.comment;
  const aliceNotifications = await alice.client.request('/notifications');
  assert.ok(
    aliceNotifications.data.notifications.some(
      (notification) => notification.type === 'mention' && notification.commentId === comment.id,
    ),
    'mentioned owner receives a mention notification',
  );
  const viewerComment = await carol.client.request(`${task1Path}/comments`, {
    method: 'POST',
    body: { body: 'viewers cannot comment' },
  });
  assert.equal(viewerComment.response.status, 403);
  const foreignEdit = await alice.client.request(`${task1Path}/comments/${comment.id}`, {
    method: 'PATCH',
    body: { body: 'owner cannot edit someone else' },
  });
  assert.equal(foreignEdit.response.status, 403);
  assert.equal(foreignEdit.data.error.code, 'COMMENT_FORBIDDEN');
  const ownEdit = await bob.client.request(`${task1Path}/comments/${comment.id}`, {
    method: 'PATCH',
    body: { body: 'Working on it, updated' },
  });
  assert.equal(ownEdit.response.status, 200);
  assert.ok(ownEdit.data.comment.editedAt, 'editing stamps editedAt');
  const moderationDelete = await alice.client.request(`${task1Path}/comments/${comment.id}`, {
    method: 'DELETE',
  });
  assert.equal(moderationDelete.response.status, 204, 'owner can moderate any comment');
  const ownComment = await bob.client.request(`${task1Path}/comments`, {
    method: 'POST',
    body: { body: 'temporary note' },
  });
  const ownDelete = await bob.client.request(
    `${task1Path}/comments/${ownComment.data.comment.id}`,
    { method: 'DELETE' },
  );
  assert.equal(ownDelete.response.status, 204);
  const listed = await carol.client.request(`${task1Path}/comments`);
  assert.equal(listed.response.status, 200, 'viewers can read comments');
  assert.equal(listed.data.comments.length, 0);
  const taskDetails = await alice.client.request(task1Path);
  const actions = taskDetails.data.activity.map((entry) => entry.action);
  assert.ok(actions.includes('task_created'));
  assert.ok(actions.includes('comment_added'));
  assert.ok(actions.includes('comment_deleted'));
  console.log('PASS comments with mentions, edit/delete permissions, and activity timeline');

  const prefsOff = await bob.client.request('/users/me/notification-preferences', {
    method: 'PATCH',
    body: { notifyOnAssignment: false },
  });
  assert.equal(prefsOff.response.status, 200);
  assert.equal(prefsOff.data.preferences.notifyOnAssignment, false);
  const task2Response = await alice.client.request(`${projectPath}/tasks`, {
    method: 'POST',
    body: { columnId: todo.id, title: 'Quiet assignment', assigneeId: bob.userId },
  });
  assert.equal(task2Response.response.status, 201);
  const task2 = task2Response.data.task;
  const quietNotifications = await bob.client.request('/notifications');
  assert.ok(
    !quietNotifications.data.notifications.some(
      (notification) => notification.type === 'task_assigned' && notification.taskId === task2.id,
    ),
    'assignment notifications respect user preferences',
  );
  const prefsOn = await bob.client.request('/users/me/notification-preferences', {
    method: 'PATCH',
    body: { notifyOnAssignment: true },
  });
  assert.equal(prefsOn.data.preferences.notifyOnAssignment, true);
  const reassign = await alice.client.request(`${projectPath}/tasks/${task2.id}`, {
    method: 'PATCH',
    body: { assigneeId: carol.userId },
  });
  assert.equal(reassign.response.status, 200);
  const carolNotifications = await carol.client.request('/notifications');
  assert.ok(
    carolNotifications.data.notifications.some(
      (notification) => notification.type === 'task_reassigned' && notification.taskId === task2.id,
    ),
    'reassignment notifies the new assignee',
  );
  console.log('PASS notification preferences and reassignment notifications');

  const uploaded = await bob.client.raw(`${task1Path}/attachments`, {
    method: 'POST',
    body: uploadBody(pngBytes, 'pixel.png', 'image/png'),
  });
  assert.equal(uploaded.status, 201);
  const attachment = (await uploaded.json()).attachment;
  assert.equal(attachment.fileName, 'pixel.png');
  assert.equal(attachment.sizeBytes, pngBytes.length);
  assert.equal(attachment.storageKey, undefined, 'storage details must not leak');
  assert.equal(attachment.provider, undefined);
  const attachmentList = await carol.client.request(`${task1Path}/attachments`);
  assert.equal(attachmentList.data.attachments.length, 1);
  const inline = await bob.client.raw(
    `${task1Path}/attachments/${attachment.id}/file?disposition=inline`,
  );
  assert.equal(inline.status, 200);
  assert.equal(inline.headers.get('content-type'), 'image/png');
  assert.deepEqual(Buffer.from(await inline.arrayBuffer()), pngBytes);
  const download = await bob.client.raw(`${task1Path}/attachments/${attachment.id}/file`);
  assert.ok(
    download.headers.get('content-disposition').startsWith('attachment'),
    'default disposition downloads',
  );
  await download.arrayBuffer();
  const viewerUpload = await carol.client.raw(`${task1Path}/attachments`, {
    method: 'POST',
    body: uploadBody(pngBytes, 'pixel.png', 'image/png'),
  });
  assert.equal(viewerUpload.status, 403);
  const exeUpload = await bob.client.raw(`${task1Path}/attachments`, {
    method: 'POST',
    body: uploadBody(Buffer.from('MZ'), 'tool.exe', 'application/x-msdownload'),
  });
  assert.equal(exeUpload.status, 400);
  assert.equal((await exeUpload.json()).error.code, 'FILE_TYPE_NOT_ALLOWED');
  const mismatchUpload = await bob.client.raw(`${task1Path}/attachments`, {
    method: 'POST',
    body: uploadBody(pngBytes, 'notes.txt', 'image/png'),
  });
  assert.equal(mismatchUpload.status, 400);
  assert.equal((await mismatchUpload.json()).error.code, 'FILE_TYPE_NOT_ALLOWED');
  const attachmentDelete = await alice.client.request(`${task1Path}/attachments/${attachment.id}`, {
    method: 'DELETE',
  });
  assert.equal(attachmentDelete.response.status, 204, 'owner can moderate attachments');
  const afterDelete = await alice.client.request(`${task1Path}/attachments`);
  assert.equal(afterDelete.data.attachments.length, 0);
  console.log('PASS attachment upload, preview, download, validation, and deletion');

  const tomorrow = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
  const task3Response = await alice.client.request(`${projectPath}/tasks`, {
    method: 'POST',
    body: {
      columnId: todo.id,
      title: 'Due soon',
      assigneeId: bob.userId,
      dueDate: tomorrow,
    },
  });
  assert.equal(task3Response.response.status, 201);
  const task3 = task3Response.data.task;
  const firstSweep = await runDeadlineReminderSweep();
  assert.ok(firstSweep >= 1, 'sweep creates a deadline reminder');
  const deadlineNotifications = await bob.client.request('/notifications');
  assert.ok(
    deadlineNotifications.data.notifications.some(
      (notification) => notification.type === 'deadline_soon' && notification.taskId === task3.id,
    ),
  );
  const secondSweep = await runDeadlineReminderSweep();
  assert.equal(secondSweep, 0, 'repeated sweeps do not duplicate reminders');
  console.log('PASS approaching-deadline reminders with daily dedupe');

  const bobSocket = await connectSocket(bob.client.getToken());
  openSockets.push(bobSocket);
  bobSocket.emit('workspace:join', workspace.id);
  await sleep(400);
  const commentEvent = waitForEvent(bobSocket, 'comment:added');
  const notificationEvent = waitForEvent(bobSocket, 'notification:new');
  const realtimeComment = await alice.client.request(`${task1Path}/comments`, {
    method: 'POST',
    body: { body: 'Realtime check' },
  });
  assert.equal(realtimeComment.response.status, 201);
  const commentPayload = await commentEvent;
  assert.equal(commentPayload.taskId, task1.id);
  assert.equal(commentPayload.comment.body, 'Realtime check');
  const notificationPayload = await notificationEvent;
  assert.equal(notificationPayload.notification.type, 'comment_added');
  assert.equal(notificationPayload.notification.taskId, task1.id);
  await assert.rejects(
    connectSocket('not-a-valid-token'),
    (error) => error.message === 'AUTHENTICATION_REQUIRED',
    'socket connections require a valid access token',
  );
  console.log('PASS authenticated sockets with workspace events and notification pushes');

  const beforeRead = await bob.client.request('/notifications');
  assert.ok(beforeRead.data.unreadCount > 0);
  const unread = beforeRead.data.notifications.find((notification) => !notification.readAt);
  const markRead = await bob.client.request(`/notifications/${unread.id}/read`, {
    method: 'POST',
  });
  assert.equal(markRead.response.status, 200);
  assert.ok(markRead.data.notification.readAt);
  const afterRead = await bob.client.request('/notifications');
  assert.equal(afterRead.data.unreadCount, beforeRead.data.unreadCount - 1);
  const markAll = await bob.client.request('/notifications/read-all', { method: 'POST' });
  assert.equal(markAll.response.status, 200);
  const afterAll = await bob.client.request('/notifications');
  assert.equal(afterAll.data.unreadCount, 0);
  console.log('PASS read, unread, and mark-all-read states');

  const foreignWorkspace = await alice.client.request(
    `/workspaces/${randomUUID()}/projects/${project.id}/tasks/${task1.id}/comments`,
  );
  assert.equal(foreignWorkspace.response.status, 404);
  const malformedComment = await alice.client.request(`${task1Path}/comments/not-a-uuid`, {
    method: 'PATCH',
    body: { body: 'nope' },
  });
  assert.equal(malformedComment.response.status, 404);
  bobSocket.disconnect();
  const removeBob = await alice.client.request(`${workspacePath}/members/${bob.userId}`, {
    method: 'DELETE',
  });
  assert.equal(removeBob.response.status, 204);
  const removedComments = await bob.client.request(`${task1Path}/comments`);
  assert.equal(removedComments.response.status, 404, 'removed members lose comment access');
  const removedSocket = await connectSocket(bob.client.getToken());
  openSockets.push(removedSocket);
  removedSocket.emit('workspace:join', workspace.id);
  await sleep(400);
  const silence = expectSilence(removedSocket, 'comment:added', 1500);
  const afterRemoval = await alice.client.request(`${task1Path}/comments`, {
    method: 'POST',
    body: { body: 'after removal' },
  });
  assert.equal(afterRemoval.response.status, 201);
  await silence;
  console.log('PASS tenant isolation and join-time room authorization');

  const activityFeed = await alice.client.request(`${workspacePath}/activity`);
  assert.equal(activityFeed.response.status, 200);
  const feedActions = activityFeed.data.activity.map((entry) => entry.action);
  assert.ok(feedActions.includes('task_created'));
  assert.ok(feedActions.includes('comment_added'));
  const projectEntries = activityFeed.data.activity.filter((entry) => entry.projectId);
  assert.ok(projectEntries.length > 0);
  assert.ok(
    projectEntries.every((entry) => entry.projectName === 'Collab Project'),
    'project-scoped activity entries carry the project name',
  );
  assert.ok(
    activityFeed.data.activity.some((entry) => !entry.projectId && entry.projectName === null),
    'workspace-level activity entries have no project name',
  );
  console.log('PASS workspace activity feed');

  console.log('Collaboration flow verified.');
} finally {
  for (const socket of openSockets) socket.disconnect();
  await prisma.workspace.deleteMany({ where: { id: { in: createdWorkspaceIds } } });
  await prisma.user.deleteMany({ where: { email: { in: createdEmails } } });
  await prisma.$disconnect();
  console.log('Temporary verification accounts and workspaces removed.');
}
