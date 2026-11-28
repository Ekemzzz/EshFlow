import assert from 'node:assert/strict';
import { test } from 'node:test';
import { completionRate, percentChange } from '../src/lib/analytics.js';
import { activityQuerySchema } from '../src/validation/activity.validation.js';

test('percentChange compares against a previous value', () => {
  assert.equal(percentChange(150, 100), 50);
  assert.equal(percentChange(50, 100), -50);
  assert.equal(percentChange(100, 100), 0);
  assert.equal(percentChange(7, 3), 133);
});

test('percentChange treats a zero baseline without dividing by it', () => {
  assert.equal(percentChange(0, 0), 0);
  assert.equal(percentChange(1, 0), 100);
  assert.equal(percentChange(25, 0), 100);
});

test('completionRate rounds to whole percentages and survives empty input', () => {
  assert.equal(completionRate(0, 0), 0);
  assert.equal(completionRate(3, 8), 38);
  assert.equal(completionRate(1, 3), 33);
  assert.equal(completionRate(2, 3), 67);
  assert.equal(completionRate(5, 5), 100);
});

test('activity query defaults to one page and clamps the limit', () => {
  assert.deepEqual(activityQuerySchema.parse({}), { limit: 50 });
  assert.equal(activityQuerySchema.parse({ limit: '10' }).limit, 10);
  assert.equal(activityQuerySchema.parse({ limit: 100 }).limit, 100);
  assert.throws(() => activityQuerySchema.parse({ limit: 101 }));
  assert.throws(() => activityQuerySchema.parse({ limit: 0 }));
});

test('activity query accepts only ISO cursor timestamps', () => {
  const before = new Date().toISOString();
  assert.equal(activityQuerySchema.parse({ before }).before, before);
  assert.throws(() => activityQuerySchema.parse({ before: '11/01/2026' }));
  assert.throws(() => activityQuerySchema.parse({ before: 'not-a-date' }));
});
