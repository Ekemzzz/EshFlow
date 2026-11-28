// Phase 11 security verification: anonymous access, cross-tenant probing on
// every endpoint family, role enforcement, validation hard limits, origin
// gating, refresh-token rotation, and error-envelope consistency — against
// the live backend. Run AFTER verify-journey-flow.mjs in the same pass: the
// final login-burst probe consumes the login rate-limit window for ~15min.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { env } from '../src/config/env.js';
import { prisma } from '../src/config/database.js';
import { addDays, todayInTimezone } from '../src/lib/dates.js';
import { hashPassword } from '../src/lib/password.js';

const baseUrl = `${env.BACKEND_URL}/api/v1`;
const suffix = `${Date.now()}.${Math.random().toString(36).slice(2)}`;
const password = 'SecTestPass11-2026';
const createdWorkspaceIds = [];
const createdEmails = [];
const today = todayInTimezone('UTC');

function createClient(cookieOverride) {
  let cookie = cookieOverride ?? '';
  let token = '';
  async function request(
    path,
    { method = 'GET', body, useToken = true, rawBody, headers = {}, origin } = {},
  ) {
    const response = await fetch(`${baseUrl}${path}`, {
      method,
      headers: {
        Origin: origin ?? env.FRONTEND_URL,
        Accept: 'application/json',
        ...(body || rawBody ? { 'Content-Type': 'application/json' } : {}),
        ...(useToken && token ? { Authorization: `Bearer ${token}` } : {}),
        ...(cookie ? { Cookie: cookie } : {}),
        ...headers,
      },
      ...(rawBody ? { body: rawBody } : body ? { body: JSON.stringify(body) } : {}),
    });
    const setCookie = response.headers
      .getSetCookie()
      .find((value) => value.startsWith('eshflow_refresh='));
    if (setCookie) cookie = setCookie.split(';')[0];
    const data = response.status === 204 ? null : await response.json().catch(() => null);
    return { response, data, cookie };
  }
  return {
    request,
    setToken(value) {
      token = value;
    },
  };
}

function assertEnvelope(label, data) {
  assert.ok(data?.error, `${label}: errors use the { error } envelope`);
  for (const field of ['code', 'message', 'requestId']) {
    assert.equal(typeof data.error[field], 'string', `${label}: error.${field} is a string`);
  }
  const serialized = JSON.stringify(data);
  assert.ok(!serialized.includes('stack'), `${label}: no stack exposed`);
  assert.ok(!serialized.includes('prisma'), `${label}: no driver internals exposed`);
  assert.ok(!serialized.includes(password), `${label}: no submitted secrets echoed`);
}

function expectError(label, result, status, code = null) {
  assert.equal(result.response.status, status, `${label}: status ${status}`);
  if (code) assert.equal(result.data.error.code, code, `${label}: code ${code}`);
  assertEnvelope(label, result.data);
}

async function seedAndLogin(label) {
  const email = `secure.${label}.${suffix}@example.com`;
  createdEmails.push(email);
  const user = await prisma.user.create({
    data: {
      email,
      fullName: `Security ${label}`,
      passwordHash: await hashPassword(password),
      emailVerifiedAt: new Date(),
    },
  });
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
  // --- Setup over the API first (owner victim + attacker with their own
  // tenant + a bound-checked viewer member), then drop the pooled client so
  // Neon's idle-socket error cannot fire mid-probes.
  const victim = await seedAndLogin('victim');
  const attacker = await seedAndLogin('attacker');

  const victimWs = (
    await victim.client.request('/workspaces', {
      method: 'POST',
      body: { name: 'Victor Corp' },
    })
  ).data.workspace;
  createdWorkspaceIds.push(victimWs.id);
  const attackerWs = (
    await attacker.client.request('/workspaces', {
      method: 'POST',
      body: { name: 'Mallory LLC' },
    })
  ).data.workspace;
  createdWorkspaceIds.push(attackerWs.id);

  // Carol is a plain viewer member of the victim workspace.
  const carolEmail = `secure.carol.${suffix}@example.com`;
  createdEmails.push(carolEmail);
  const carolUser = await prisma.user.create({
    data: {
      email: carolEmail,
      fullName: 'Security carol',
      passwordHash: await hashPassword(password),
      emailVerifiedAt: new Date(),
    },
  });
  await prisma.workspaceMember.create({
    data: { workspaceId: victimWs.id, userId: carolUser.id, role: 'viewer' },
  });
  await prisma.$disconnect();

  const carolClient = createClient();
  const carolLogin = await carolClient.request('/auth/login', {
    method: 'POST',
    body: { email: carolEmail, password },
    useToken: false,
  });
  assert.equal(carolLogin.response.status, 200);
  carolClient.setToken(carolLogin.data.accessToken);

  const victimWsPath = `/workspaces/${victimWs.id}`;
  const attackerWsPath = `/workspaces/${attackerWs.id}`;
  const victimProject = (
    await victim.client.request(`${victimWsPath}/projects`, {
      method: 'POST',
      body: { name: 'Secret Recipe' },
    })
  ).data.project;
  const victimProjectPath = `${victimWsPath}/projects/${victimProject.id}`;
  const columns = (await victim.client.request(victimProjectPath)).data.columns;
  const todo = columns.find((column) => column.name === 'To Do');
  const victimTask = (
    await victim.client.request(`${victimProjectPath}/tasks`, {
      method: 'POST',
      body: { columnId: todo.id, title: 'Classified task' },
    })
  ).data.task;
  const victimMilestone = (
    await victim.client.request(`${victimProjectPath}/milestones`, {
      method: 'POST',
      body: { title: 'Confidential milestone', dueDate: addDays(today, 2) },
    })
  ).data.milestone;
  const victimInvitation = (
    await victim.client.request(`${victimWsPath}/invitations`, {
      method: 'POST',
      body: { email: `later.${suffix}@example.com`, role: 'member' },
    })
  ).data;

  console.log('SETUP complete: two tenants plus seeded viewer, pooled client idle');

  // --- 1. Anonymous callers reach nothing but health.
  const anon = createClient();
  for (const path of [
    '/auth/me',
    '/workspaces',
    `${victimWsPath}/dashboard`,
    `${victimWsPath}/reports`,
    `${victimWsPath}/projects`,
    '/notifications',
    `/workspaces/${randomUUID()}/projects/${victimProject.id}/tasks/${victimTask.id}/comments`,
  ]) {
    expectError(`anon GET ${path}`, await anon.request(path, { useToken: false }), 401);
  }
  console.log('PASS anonymous requests are rejected with 401 on every family');

  // --- 2. Cross-tenant: the victim's workspace simply does not exist for the
  // attacker, on every endpoint family, GET and mutating alike.
  const crossChecks = [
    ['GET', victimWsPath],
    ['GET', `${victimWsPath}/dashboard`],
    ['GET', `${victimWsPath}/calendar?from=${today}&to=${today}`],
    ['GET', `${victimWsPath}/reports`],
    ['GET', `${victimWsPath}/activity`],
    ['GET', `${victimWsPath}/projects`],
    ['POST', `${victimWsPath}/projects`, { name: 'Evil project' }],
    ['GET', `${victimWsPath}/invitations`],
    ['POST', `${victimWsPath}/invitations`, { email: 'evil@example.com', role: 'admin' }],
    ['GET', `${victimWsPath}/members/${carolUser.id}/tasks`],
    ['PATCH', `${victimWsPath}/members/${carolUser.id}`, { role: 'admin' }],
    ['DELETE', `${victimWsPath}/members/${carolUser.id}`],
    ['PATCH', `${victimWsPath}`, { name: 'Hijacked' }],
    ['POST', `${victimWsPath}/transfer-ownership`, { userId: attacker.userId }],
  ];
  for (const [method, path, body] of crossChecks) {
    expectError(
      `attacker ${method} ${path}`,
      await attacker.client.request(path, { method, body, useToken: true }),
      404,
      'WORKSPACE_NOT_FOUND',
    );
  }
  console.log('PASS non-members get 404 on every workspace endpoint family');

  // --- 3. Nested ids from the attacker's own tenant context.
  expectError(
    'foreign project under own workspace',
    await attacker.client.request(`${attackerWsPath}/projects/${victimProject.id}`),
    404,
    'PROJECT_NOT_FOUND',
  );
  expectError(
    'foreign project task read',
    await attacker.client.request(
      `${attackerWsPath}/projects/${victimProject.id}/tasks/${victimTask.id}`,
    ),
    404,
    'PROJECT_NOT_FOUND',
  );
  expectError(
    'foreign milestone under own project context',
    await attacker.client.request(
      `${attackerWsPath}/projects/${victimProject.id}/milestones/${victimMilestone.id}`,
    ),
    404,
    'PROJECT_NOT_FOUND',
  );
  expectError(
    'foreign invitation accept attempt',
    await attacker.client.request('/invitations/accept', {
      method: 'POST',
      body: { token: new URL(victimInvitation.developmentAction.url).searchParams.get('token') },
    }),
    403,
    'INVITATION_EMAIL_MISMATCH',
  );
  const ownRead = await victim.client.request(victimProjectPath);
  assert.equal(ownRead.response.status, 200, 'victim still reads own project');
  console.log('PASS nested-id lookups cannot escape the caller tenant');

  // --- 4. Role enforcement inside the victim workspace.
  const viewerComment = await carolClient.request(
    `${victimProjectPath}/tasks/${victimTask.id}/comments`,
    { method: 'POST', body: { body: 'should not exist' } },
  );
  expectError('viewer cannot comment', viewerComment, 403);
  expectError(
    'viewer cannot invite',
    await carolClient.request(`${victimWsPath}/invitations`, {
      method: 'POST',
      body: { email: 'x@example.com', role: 'member' },
    }),
    403,
    'WORKSPACE_FORBIDDEN',
  );
  expectError(
    'viewer cannot create tasks',
    await carolClient.request(`${victimProjectPath}/tasks`, {
      method: 'POST',
      body: { columnId: todo.id, title: 'nope' },
    }),
    403,
  );
  console.log('PASS read-only viewers are blocked from every mutation');

  // --- 5. Input validation hard limits.
  expectError(
    'unknown enum value',
    await victim.client.request(`${victimProjectPath}/tasks/${victimTask.id}`, {
      method: 'PATCH',
      body: { priority: 'critical-async' },
    }),
    400,
  );
  expectError(
    'reversed report range',
    await victim.client.request(`${victimWsPath}/reports?from=${today}&to=2020-01-01`),
    400,
  );
  expectError(
    'activity limit above maximum',
    await victim.client.request(`${victimWsPath}/activity?limit=999`),
    400,
  );
  expectError(
    'activity cursor is not a timestamp',
    await victim.client.request(`${victimWsPath}/activity?before=yesterday`),
    400,
  );
  expectError(
    'malformed workspace id',
    await victim.client.request('/workspaces/not-a-uuid'),
    404,
    'WORKSPACE_NOT_FOUND',
  );
  expectError(
    'invalid JSON body',
    await victim.client.request(`${victimWsPath}/projects`, {
      method: 'POST',
      rawBody: '{"name": broken',
    }),
    400,
    'INVALID_JSON',
  );
  expectError(
    'oversized body rejected at the parser',
    await victim.client.request(`${victimWsPath}/projects`, {
      method: 'POST',
      rawBody: JSON.stringify({ name: 'x'.repeat(1_500_000) }),
    }),
    413,
  );
  const okPage = await victim.client.request(`${victimWsPath}/activity?limit=1`);
  assert.equal(okPage.response.status, 200);
  assert.ok(Array.isArray(okPage.data.activity) && okPage.data.activity.length <= 1);
  console.log('PASS validation, pagination, parser limits, and envelopes hold');

  // --- 6. Origin gate (CSRF posture for cookie-authenticated mutations).
  const evilOrigin = await attacker.client.request('/workspaces', {
    method: 'POST',
    body: { name: 'CSRF attempt' },
    origin: 'https://evil.example',
  });
  expectError('untrusted origin mutation', evilOrigin, 403, 'UNTRUSTED_ORIGIN');
  console.log('PASS mutations from foreign origins are refused');

  // --- 7. Refresh rotation: single-use cookies and revoked-session logout.
  const fresh = createClient();
  const login = await fresh.request('/auth/login', {
    method: 'POST',
    body: { email: victim.email, password },
    useToken: false,
  });
  assert.equal(login.response.status, 200);
  const firstCookie = login.cookie.split('=')[1];
  const rotated = await fresh.request('/auth/refresh', { method: 'POST', useToken: false });
  assert.equal(rotated.response.status, 200);
  const secondCookie = rotated.cookie.split('=')[1];
  assert.notEqual(firstCookie, secondCookie, 'refresh token rotates on use');
  const replay = await createClient(`eshflow_refresh=${firstCookie}`).request('/auth/refresh', {
    method: 'POST',
    useToken: false,
  });
  expectError('stale refresh replay', replay, 401);
  await fresh.request('/auth/logout', { method: 'POST', useToken: false });
  expectError(
    'access token dies with its session',
    await (() => {
      const c = createClient();
      c.setToken(login.data.accessToken);
      return c.request('/auth/me');
    })(),
    401,
    'SESSION_INVALID',
  );
  console.log('PASS refresh tokens rotate, replay dies, logout revokes sessions');

  // --- 8. Login throttling against password guessing (last: poisons the
  // login window for ~15 minutes by design).
  let sawLimit = false;
  for (let attempt = 0; attempt < 14 && !sawLimit; attempt += 1) {
    const wrong = await createClient().request('/auth/login', {
      method: 'POST',
      body: { email: victim.email, password: `wrong-${attempt}passphrase` },
      useToken: false,
    });
    if (wrong.response.status === 429) {
      expectError('login burst', wrong, 429, 'LOGIN_RATE_LIMITED');
      sawLimit = true;
    } else {
      assert.equal(wrong.response.status, 401);
    }
  }
  assert.ok(sawLimit, 'repeated bad logins must trip the limiter');
  console.log('PASS brute-force logins are rate limited');

  console.log('Security verification complete: no cross-tenant path found.');
} finally {
  await prisma.workspace.deleteMany({ where: { id: { in: createdWorkspaceIds } } });
  await prisma.user.deleteMany({ where: { email: { in: createdEmails } } });
  await prisma.$disconnect();
  console.log('Temporary security accounts and workspaces removed.');
}
