import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  addDays,
  dateKey,
  daySpan,
  isOverdueOn,
  parseDateOnly,
  todayInTimezone,
} from '../src/lib/dates.js';
import { toPublicMilestone } from '../src/lib/milestone-serializer.js';
import { calendarQuerySchema } from '../src/validation/calendar.validation.js';
import {
  createMilestoneSchema,
  updateMilestoneSchema,
} from '../src/validation/milestone.validation.js';

test('today follows the viewer time zone across the date line', () => {
  const instant = new Date('2026-11-19T23:30:00Z');
  assert.equal(todayInTimezone('UTC', instant), '2026-11-19');
  assert.equal(todayInTimezone('Pacific/Kiritimati', instant), '2026-11-20');
  assert.equal(todayInTimezone('America/New_York', instant), '2026-11-19');
  const early = new Date('2026-11-19T02:00:00Z');
  assert.equal(todayInTimezone('America/New_York', early), '2026-11-18');
});

test('date helpers handle month boundaries and null deadlines', () => {
  assert.equal(addDays('2026-11-30', 1), '2026-12-01');
  assert.equal(addDays('2026-03-01', -1), '2026-02-28');
  assert.equal(dateKey(null), null);
  assert.equal(dateKey('2026-11-19T00:00:00.000Z'), '2026-11-19');
  assert.equal(daySpan('2026-11-01', '2026-11-30'), 29);
  assert.equal(parseDateOnly('2026-11-19').toISOString(), '2026-11-19T00:00:00.000Z');
});

test('overdue compares calendar dates, not instants', () => {
  const dueToday = '2026-11-19T00:00:00.000Z';
  assert.equal(isOverdueOn(dueToday, '2026-11-19'), false);
  assert.equal(isOverdueOn(dueToday, '2026-11-20'), true);
  assert.equal(isOverdueOn(null, '2026-11-20'), false);
});

test('calendar query validates ranges, filters, and completion flag', () => {
  const parsed = calendarQuerySchema.parse({ from: '2026-11-01', to: '2026-11-30' });
  assert.equal(parsed.includeCompleted, false);
  assert.equal(
    calendarQuerySchema.parse({
      from: '2026-11-01',
      to: '2026-11-30',
      includeCompleted: 'true',
      assigneeId: 'unassigned',
    }).includeCompleted,
    true,
  );
  assert.throws(() => calendarQuerySchema.parse({ from: '2026-11-30', to: '2026-11-01' }));
  assert.throws(() => calendarQuerySchema.parse({ from: '2026-01-01', to: '2026-12-31' }));
  assert.throws(() => calendarQuerySchema.parse({ from: '2026-02-30', to: '2026-03-05' }));
  assert.throws(() => calendarQuerySchema.parse({ from: '11/01/2026', to: '2026-11-30' }));
  assert.throws(() =>
    calendarQuerySchema.parse({ from: '2026-11-01', to: '2026-11-30', assigneeId: 'nope' }),
  );
});

test('milestone validation requires a title and date, updates stay partial', () => {
  const created = createMilestoneSchema.parse({ title: '  Beta launch  ', dueDate: '2026-12-01' });
  assert.equal(created.title, 'Beta launch');
  assert.throws(() => createMilestoneSchema.parse({ title: 'Beta' }));
  assert.throws(() => createMilestoneSchema.parse({ title: 'B', dueDate: '2026-12-01' }));
  assert.deepEqual(updateMilestoneSchema.parse({ completed: true }), { completed: true });
  assert.throws(() => updateMilestoneSchema.parse({}));
  assert.throws(() => updateMilestoneSchema.parse({ completed: 'yes' }));
});

test('milestone serializer hides nothing sensitive and falls back names', () => {
  const milestone = toPublicMilestone({
    id: 'm1',
    projectId: 'p1',
    title: 'Beta',
    description: null,
    dueDate: new Date('2026-12-01T00:00:00Z'),
    completedAt: null,
    createdById: 'u1',
    createdAt: new Date(),
    updatedAt: new Date(),
  });
  assert.equal(milestone.createdByName, null);
  assert.equal(milestone.completedAt, null);
});
