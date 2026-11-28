import assert from 'node:assert/strict';
import test from 'node:test';
import { moveTaskInTransaction } from '../src/services/task.service.js';
import { moveTaskSchema } from '../src/validation/task.validation.js';

const columnId = '11111111-1111-4111-8111-111111111111';

test('move validation accepts dense positions and optional append', () => {
  assert.equal(moveTaskSchema.safeParse({ columnId, position: 0 }).success, true);
  assert.equal(moveTaskSchema.safeParse({ columnId }).success, true);
  assert.equal(moveTaskSchema.safeParse({ columnId, position: -1 }).success, false);
  assert.equal(moveTaskSchema.safeParse({ columnId, position: 1.5 }).success, false);
  assert.equal(moveTaskSchema.safeParse({ columnId: 'nope', position: 0 }).success, false);
});

const project = { id: 'p1', workspaceId: 'w1' };
const todoColumn = { id: 'c-todo', projectId: 'p1', isDone: false };
const doneColumn = { id: 'c-done', projectId: 'p1', isDone: true };

function makeStub({ guardCount = 1, targetTasks = [] } = {}) {
  const calls = { updates: [], activities: [] };
  const transaction = {
    boardColumn: {
      findFirst: async ({ where }) =>
        [todoColumn, doneColumn].find(
          (column) => column.id === where.id && column.projectId === where.projectId,
        ) ?? null,
      findUnique: async ({ where }) =>
        [todoColumn, doneColumn].find((column) => column.id === where.id) ?? null,
    },
    task: {
      findMany: async () => targetTasks.map((task) => ({ id: task.id })),
      updateMany: async (args) => {
        calls.updates.push(args);
        return { count: calls.updates.length === 1 ? guardCount : 1 };
      },
      findUnique: async () => ({ id: 't1', completedAt: calls.updates[0]?.data.completedAt }),
    },
    activity: {
      create: async ({ data }) => {
        calls.activities.push(data);
      },
    },
  };
  return { transaction, calls };
}

function makeTask(overrides = {}) {
  return {
    id: 't1',
    columnId: 'c-todo',
    position: 1,
    completedAt: null,
    archivedAt: null,
    ...overrides,
  };
}

test('move guard rejects concurrent movement with 409', async () => {
  const { transaction } = makeStub({ guardCount: 0 });
  await assert.rejects(
    moveTaskInTransaction(transaction, project, makeTask(), 'u1', {
      columnId: 'c-done',
      position: 0,
    }),
    (error) => error.statusCode === 409 && error.code === 'TASK_MOVE_CONFLICT',
  );
});

test('move validates target column and position bounds', async () => {
  const { transaction } = makeStub({ targetTasks: [{ id: 't2' }] });
  await assert.rejects(
    moveTaskInTransaction(transaction, project, makeTask(), 'u1', {
      columnId: 'c-missing',
      position: 0,
    }),
    (error) => error.code === 'COLUMN_NOT_IN_PROJECT',
  );
  await assert.rejects(
    moveTaskInTransaction(transaction, project, makeTask(), 'u1', {
      columnId: 'c-todo',
      position: 5,
    }),
    (error) => error.code === 'TASK_POSITION_INVALID',
  );
  await assert.rejects(
    moveTaskInTransaction(transaction, project, makeTask({ archivedAt: new Date() }), 'u1', {
      columnId: 'c-todo',
      position: 0,
    }),
    (error) => error.code === 'TASK_ARCHIVED',
  );
});

test('entering a done column stamps completion and records activity', async () => {
  const { transaction, calls } = makeStub();
  await moveTaskInTransaction(transaction, project, makeTask(), 'u1', {
    columnId: 'c-done',
    position: 0,
  });
  assert.ok(calls.updates[0].data.completedAt instanceof Date);
  const actions = calls.activities.map((entry) => entry.action);
  assert.deepEqual(actions, ['task_moved', 'task_completed']);
});

test('leaving a done column clears completion; staying keeps the stamp', async () => {
  const stamp = new Date('2026-11-01T10:00:00Z');
  const leaving = makeStub();
  await moveTaskInTransaction(
    leaving.transaction,
    project,
    makeTask({ columnId: 'c-done', completedAt: stamp }),
    'u1',
    { columnId: 'c-todo', position: 0 },
  );
  assert.equal(leaving.calls.updates[0].data.completedAt, null);
  assert.deepEqual(
    leaving.calls.activities.map((entry) => entry.action),
    ['task_moved', 'task_reopened'],
  );

  const staying = makeStub({ targetTasks: [{ id: 't2' }] });
  await moveTaskInTransaction(
    staying.transaction,
    project,
    makeTask({ columnId: 'c-done', position: 0, completedAt: stamp }),
    'u1',
    { columnId: 'c-done', position: 1 },
  );
  assert.equal(staying.calls.updates[0].data.completedAt, stamp);
  assert.deepEqual(
    staying.calls.activities.map((entry) => entry.action),
    ['task_moved'],
  );
});

test('moving to the same spot is a no-op without writes', async () => {
  const { transaction, calls } = makeStub({ targetTasks: [{ id: 't2' }] });
  await moveTaskInTransaction(transaction, project, makeTask(), 'u1', {
    columnId: 'c-todo',
    position: 1,
  });
  assert.equal(calls.updates.length, 0);
  assert.equal(calls.activities.length, 0);
});
