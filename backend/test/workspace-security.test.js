import assert from 'node:assert/strict';
import test from 'node:test';
import { slugify } from '../src/lib/slug.js';
import { requireWorkspaceRole } from '../src/middleware/workspace.js';
import {
  createWorkspaceSchema,
  transferOwnershipSchema,
  updateWorkspaceSchema,
} from '../src/validation/workspace.validation.js';

test('slugify produces URL-safe slugs', () => {
  assert.equal(slugify('Acme Inc'), 'acme-inc');
  assert.equal(slugify('  Café & Co!  '), 'cafe-co');
  assert.equal(slugify('!!!'), '');
});

test('workspace validation rejects invalid input', () => {
  assert.equal(createWorkspaceSchema.safeParse({ name: 'A' }).success, false);
  assert.equal(createWorkspaceSchema.safeParse({ name: 'Acme', slug: 'Bad Slug' }).success, false);
  assert.equal(createWorkspaceSchema.safeParse({ name: 'Acme', slug: 'acme' }).success, true);
  assert.equal(updateWorkspaceSchema.safeParse({}).success, false);
  assert.equal(transferOwnershipSchema.safeParse({ userId: 'not-a-uuid' }).success, false);
});

function runRoleMiddleware(roles, membership) {
  let error = null;
  const middleware = requireWorkspaceRole(...roles);
  middleware({ membership }, {}, (nextError) => {
    error = nextError ?? null;
  });
  return error;
}

test('role middleware enforces the permission boundary', () => {
  assert.equal(runRoleMiddleware(['owner', 'admin'], { role: 'owner' }), null);
  assert.equal(runRoleMiddleware(['owner', 'admin'], { role: 'admin' }), null);
  assert.equal(
    runRoleMiddleware(['owner', 'admin'], { role: 'member' })?.code,
    'WORKSPACE_FORBIDDEN',
  );
  assert.equal(
    runRoleMiddleware(['owner', 'admin'], { role: 'viewer' })?.code,
    'WORKSPACE_FORBIDDEN',
  );
  assert.equal(runRoleMiddleware(['owner'], { role: 'admin' })?.code, 'WORKSPACE_FORBIDDEN');
  assert.equal(runRoleMiddleware(['owner'], undefined)?.code, 'WORKSPACE_FORBIDDEN');
});
