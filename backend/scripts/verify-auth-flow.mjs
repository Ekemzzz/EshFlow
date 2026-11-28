import assert from 'node:assert/strict';
import { env } from '../src/config/env.js';
import { prisma } from '../src/config/database.js';

assert.equal(
  env.EMAIL_PROVIDER,
  'disabled',
  'This smoke test requires development email delivery.',
);

const baseUrl = `${env.BACKEND_URL}/api/v1`;
const email = `phase2.${Date.now()}.${Math.random().toString(36).slice(2)}@example.com`;
const initialPassword = 'Phase2TestPass9';
const changedPassword = 'Phase2NewPass9';
let refreshCookie = '';

async function request(path, { method = 'GET', body, token, cookie = refreshCookie } = {}) {
  const response = await fetch(`${baseUrl}${path}`, {
    method,
    headers: {
      Origin: env.FRONTEND_URL,
      Accept: 'application/json',
      ...(body ? { 'Content-Type': 'application/json' } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(cookie ? { Cookie: cookie } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  const setCookies = response.headers.getSetCookie();
  const nextRefreshCookie = setCookies.find((value) => value.startsWith('eshflow_refresh='));
  if (nextRefreshCookie) refreshCookie = nextRefreshCookie.split(';')[0];
  const data = response.status === 204 ? null : await response.json();
  return { response, data, setCookies };
}

function actionToken(result) {
  assert.ok(result.data.developmentAction?.url, 'Development action link missing');
  return new URL(result.data.developmentAction.url).searchParams.get('token');
}

try {
  const registered = await request('/auth/register', {
    method: 'POST',
    body: { fullName: 'Phase Two Test', email, password: initialPassword },
  });
  assert.equal(registered.response.status, 202);
  const verificationToken = actionToken(registered);
  console.log('PASS registration');

  const unverifiedLogin = await request('/auth/login', {
    method: 'POST',
    body: { email, password: initialPassword },
  });
  assert.equal(unverifiedLogin.response.status, 403);

  const verified = await request('/auth/verify-email', {
    method: 'POST',
    body: { token: verificationToken },
  });
  assert.equal(verified.response.status, 200);
  console.log('PASS email verification and unverified-login restriction');

  const loggedIn = await request('/auth/login', {
    method: 'POST',
    body: { email, password: initialPassword },
  });
  assert.equal(loggedIn.response.status, 200);
  assert.ok(loggedIn.setCookies.some((value) => value.includes('HttpOnly')));
  let accessToken = loggedIn.data.accessToken;
  const firstCookie = refreshCookie;

  const currentUser = await request('/auth/me', { token: accessToken });
  assert.equal(currentUser.response.status, 200);
  assert.equal(currentUser.data.user.passwordHash, undefined);
  console.log('PASS login, secure cookie, and current user');

  const refreshed = await request('/auth/refresh', { method: 'POST' });
  assert.equal(refreshed.response.status, 200);
  assert.notEqual(refreshCookie, firstCookie);
  accessToken = refreshed.data.accessToken;
  const reused = await request('/auth/refresh', { method: 'POST', cookie: firstCookie });
  assert.equal(reused.response.status, 401);
  console.log('PASS refresh rotation and reuse rejection');

  const relogged = await request('/auth/login', {
    method: 'POST',
    body: { email, password: initialPassword },
  });
  assert.equal(relogged.response.status, 200);
  accessToken = relogged.data.accessToken;

  const updated = await request('/users/me', {
    method: 'PATCH',
    token: accessToken,
    body: { fullName: 'Phase Two Updated', timezone: 'Africa/Lagos' },
  });
  assert.equal(updated.response.status, 200);
  assert.equal(updated.data.user.timezone, 'Africa/Lagos');

  const passwordChanged = await request('/users/me/password', {
    method: 'POST',
    token: accessToken,
    body: { currentPassword: initialPassword, newPassword: changedPassword },
  });
  assert.equal(passwordChanged.response.status, 204);
  console.log('PASS profile update and password change');

  const recovery = await request('/auth/forgot-password', { method: 'POST', body: { email } });
  assert.equal(recovery.response.status, 202);
  const resetToken = actionToken(recovery);
  const reset = await request('/auth/reset-password', {
    method: 'POST',
    body: { token: resetToken, password: initialPassword },
  });
  assert.equal(reset.response.status, 200);
  const revokedAccess = await request('/auth/me', { token: accessToken });
  assert.equal(revokedAccess.response.status, 401);
  console.log('PASS password reset and session revocation');

  const finalLogin = await request('/auth/login', {
    method: 'POST',
    body: { email, password: initialPassword },
  });
  assert.equal(finalLogin.response.status, 200);
  const loggedOut = await request('/auth/logout', { method: 'POST' });
  assert.equal(loggedOut.response.status, 204);
  const afterLogout = await request('/auth/refresh', { method: 'POST' });
  assert.equal(afterLogout.response.status, 401);
  console.log('PASS logout');
  console.log('Authentication flow verified.');
} finally {
  await prisma.user.deleteMany({ where: { email } });
  await prisma.$disconnect();
  console.log('Temporary verification account removed.');
}
