import assert from 'node:assert/strict';
import test from 'node:test';
import jwt from 'jsonwebtoken';
import { env } from '../src/config/env.js';
import {
  generateOpaqueToken,
  hashRefreshToken,
  hashToken,
  hashesMatch,
} from '../src/lib/crypto.js';
import { parseDurationMs } from '../src/lib/duration.js';
import { hashPassword, verifyPassword } from '../src/lib/password.js';
import { parseRefreshToken, verifyAccessToken } from '../src/services/token.service.js';
import {
  loginSchema,
  registerSchema,
  updateProfileSchema,
} from '../src/validation/auth.validation.js';

test('duration parsing supports the configured token lifetimes', () => {
  assert.equal(parseDurationMs('15m'), 900000);
  assert.equal(parseDurationMs('30d'), 2592000000);
  assert.throws(() => parseDurationMs('invalid'));
});

test('action and refresh tokens are hashed without retaining the raw value', () => {
  const token = generateOpaqueToken();
  const actionHash = hashToken(token);
  const refreshHash = hashRefreshToken(token);
  assert.equal(actionHash.length, 64);
  assert.equal(refreshHash.length, 64);
  assert.notEqual(actionHash, token);
  assert.notEqual(refreshHash, token);
  assert.equal(hashesMatch(actionHash, hashToken(token)), true);
});

test('refresh token parsing rejects malformed values', () => {
  assert.equal(parseRefreshToken('not-a-token'), null);
  assert.equal(parseRefreshToken('123.short'), null);
  const valid = parseRefreshToken(`123e4567-e89b-42d3-a456-426614174000.${generateOpaqueToken()}`);
  assert.ok(valid.sessionId);
});

test('Argon2id verifies correct passwords and rejects incorrect ones', async () => {
  const hash = await hashPassword('CorrectHorse9Battery');
  assert.match(hash, /^\$argon2id\$/);
  assert.equal(await verifyPassword(hash, 'CorrectHorse9Battery'), true);
  assert.equal(await verifyPassword(hash, 'WrongHorse9Battery'), false);
});

test('access token verification rejects expired tokens', () => {
  const token = jwt.sign({ type: 'access', sid: 'session' }, env.JWT_ACCESS_SECRET, {
    subject: 'user',
    expiresIn: -1,
    issuer: 'eshflow',
    audience: 'eshflow-api',
  });
  assert.throws(() => verifyAccessToken(token), { code: 'ACCESS_TOKEN_EXPIRED' });
});

test('auth validation normalizes email and rejects weak passwords', () => {
  const parsed = loginSchema.parse({ email: '  USER@Example.COM ', password: 'anything' });
  assert.equal(parsed.email, 'user@example.com');
  assert.equal(
    registerSchema.safeParse({
      fullName: 'Test User',
      email: 'user@example.com',
      password: 'short',
    }).success,
    false,
  );
  assert.equal(updateProfileSchema.safeParse({ timezone: 'Invalid/Zone' }).success, false);
});
