import assert from 'node:assert/strict';
import test from 'node:test';
import { canCreateTask, canManageTask } from '../src/lib/task-permissions.js';
import { sortTasks } from '../src/lib/task-sort.js';
import { requireTaskManage } from '../src/middleware/task.js';
import {
  createTaskSchema,
  listTasksQuerySchema,
  updateTaskSchema,
} from '../src/validation/task.validation.js';

test('task sorting orders priority, deadlines, and board position correctly', () => {
  const tasks = [
    { id: 'a', priority: 'low', position: 0, dueDate: null, createdAt: '2026-11-01' },
    { id: 'b', priority: 'urgent', position: 1, dueDate: '2026-12-01', createdAt: '2026-11-03' },
    { id: 'c', priority: 'high', position: 2, dueDate: '2026-11-20', createdAt: '2026-11-02' },
  ];
  assert.deepEqual(
    sortTasks(tasks, 'priority').map((task) => task.id),
    ['b', 'c', 'a'],
  );
  assert.deepEqual(
    sortTasks(tasks, 'dueDate').map((task) => task.id),
    ['c', 'b', 'a'],
  );
  assert.deepEqual(
    sortTasks(tasks, 'createdAt').map((task) => task.id),
    ['b', 'c', 'a'],
  );
  assert.deepEqual(
    sortTasks(tasks, 'position').map((task) => task.id),
    ['a', 'b', 'c'],
  );
});

test('task permission rules cover creators, assignees, and viewers', () => {
  assert.equal(canCreateTask('owner'), true);
  assert.equal(canCreateTask('member'), true);
  assert.equal(canCreateTask('viewer'), false);

  const task = { createdById: 'creator', assigneeId: 'assignee' };
  assert.equal(canManageTask('owner', 'someone', task), true);
  assert.equal(canManageTask('admin', 'someone', task), true);
  assert.equal(canManageTask('member', 'creator', task), true);
  assert.equal(canManageTask('member', 'assignee', task), true);
  assert.equal(canManageTask('member', 'someone', task), false);
  assert.equal(canManageTask('viewer', 'creator', task), false);
  assert.equal(canManageTask('viewer', 'assignee', task), false);
});

test('task validation rejects invalid input', () => {
  const columnId = '11111111-1111-4111-8111-111111111111';
  assert.equal(createTaskSchema.safeParse({ title: 'No column' }).success, false);
  assert.equal(createTaskSchema.safeParse({ columnId, title: '' }).success, false);
  assert.equal(
    createTaskSchema.safeParse({ columnId, title: 'Write copy', priority: 'critical' }).success,
    false,
  );
  assert.equal(
    createTaskSchema.safeParse({ columnId, title: 'Write copy', dueDate: '2026-12-01' }).success,
    true,
  );
  assert.equal(updateTaskSchema.safeParse({}).success, false);
  assert.equal(updateTaskSchema.safeParse({ assigneeId: null }).success, true);
  assert.equal(listTasksQuerySchema.parse({}).sort, 'position');
  assert.equal(listTasksQuerySchema.safeParse({ sort: 'random' }).success, false);
  assert.equal(listTasksQuerySchema.safeParse({ assigneeId: 'unassigned' }).success, true);
});

function runManageMiddleware(role, userId, task) {
  let error = null;
  requireTaskManage({ membership: { role }, auth: { userId }, task }, {}, (nextError) => {
    error = nextError ?? null;
  });
  return error;
}

test('task manage middleware enforces the permission boundary', () => {
  const task = { createdById: 'u2', assigneeId: 'u3' };
  assert.equal(runManageMiddleware('owner', 'u1', task), null);
  assert.equal(runManageMiddleware('member', 'u2', task), null);
  assert.equal(runManageMiddleware('member', 'u3', task), null);
  assert.equal(runManageMiddleware('member', 'u1', task)?.code, 'TASK_FORBIDDEN');
  assert.equal(runManageMiddleware('viewer', 'u2', task)?.code, 'TASK_FORBIDDEN');
});
