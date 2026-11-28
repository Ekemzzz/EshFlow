import assert from 'node:assert/strict';
import test from 'node:test';
import { computeProjectProgress } from '../src/lib/project-progress.js';
import { canCreateProject, canManageProject } from '../src/lib/project-permissions.js';
import { requireProjectManage } from '../src/middleware/project.js';
import {
  createProjectSchema,
  listProjectsQuerySchema,
  updateProjectSchema,
} from '../src/validation/project.validation.js';

test('project progress handles empty and partial task sets', () => {
  assert.deepEqual(computeProjectProgress(0, 0), {
    totalTasks: 0,
    doneTasks: 0,
    progressPercent: 0,
  });
  assert.equal(computeProjectProgress(3, 1).progressPercent, 33);
  assert.equal(computeProjectProgress(3, 3).progressPercent, 100);
});

test('project permission rules follow workspace roles and ownership', () => {
  assert.equal(canCreateProject('owner'), true);
  assert.equal(canCreateProject('admin'), true);
  assert.equal(canCreateProject('member'), true);
  assert.equal(canCreateProject('viewer'), false);

  const project = { createdById: 'creator' };
  assert.equal(canManageProject('owner', 'someone', project), true);
  assert.equal(canManageProject('admin', 'someone', project), true);
  assert.equal(canManageProject('member', 'creator', project), true);
  assert.equal(canManageProject('member', 'someone', project), false);
  assert.equal(canManageProject('viewer', 'creator', project), false);
});

test('project validation rejects invalid input', () => {
  assert.equal(createProjectSchema.safeParse({ name: 'A' }).success, false);
  assert.equal(
    createProjectSchema.safeParse({ name: 'Website', dueDate: '19/11/2026' }).success,
    false,
  );
  assert.equal(
    createProjectSchema.safeParse({ name: 'Website', dueDate: '2026-12-01' }).success,
    true,
  );
  assert.equal(updateProjectSchema.safeParse({}).success, false);
  assert.equal(updateProjectSchema.safeParse({ name: 'Renamed' }).success, true);
  assert.equal(listProjectsQuerySchema.parse({}).status, 'active');
  assert.equal(listProjectsQuerySchema.safeParse({ status: 'deleted' }).success, false);
});

function runManageMiddleware(role, userId, createdById) {
  let error = null;
  requireProjectManage(
    { membership: { role }, auth: { userId }, project: { createdById } },
    {},
    (nextError) => {
      error = nextError ?? null;
    },
  );
  return error;
}

test('project manage middleware enforces the permission boundary', () => {
  assert.equal(runManageMiddleware('owner', 'u1', 'u2'), null);
  assert.equal(runManageMiddleware('admin', 'u1', 'u2'), null);
  assert.equal(runManageMiddleware('member', 'u1', 'u1'), null);
  assert.equal(runManageMiddleware('member', 'u1', 'u2')?.code, 'PROJECT_FORBIDDEN');
  assert.equal(runManageMiddleware('viewer', 'u1', 'u1')?.code, 'PROJECT_FORBIDDEN');
});
