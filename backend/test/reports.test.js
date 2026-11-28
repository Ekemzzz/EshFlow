import assert from 'node:assert/strict';
import { test } from 'node:test';
import { dateRangeKeys } from '../src/lib/dates.js';
import { reportsQuerySchema } from '../src/validation/reports.validation.js';

test('dateRangeKeys fills inclusive daily buckets across month boundaries', () => {
  assert.deepEqual(dateRangeKeys('2026-11-19', '2026-11-19'), ['2026-11-19']);
  assert.deepEqual(dateRangeKeys('2026-11-30', '2026-12-02'), [
    '2026-11-30',
    '2026-12-01',
    '2026-12-02',
  ]);
  assert.equal(dateRangeKeys('2026-01-01', '2026-12-31').length, 365);
});

test('reports query accepts defaults and validates ranges', () => {
  assert.deepEqual(reportsQuerySchema.parse({}), {});
  const parsed = reportsQuerySchema.parse({ from: '2026-11-01', to: '2026-11-30' });
  assert.equal(parsed.from, '2026-11-01');
  assert.equal(parsed.to, '2026-11-30');
  assert.throws(() => reportsQuerySchema.parse({ from: '2026-11-30', to: '2026-11-01' }));
  assert.throws(() => reportsQuerySchema.parse({ from: '2026-01-01', to: '2027-01-03' }));
  assert.ok(reportsQuerySchema.parse({ from: '2026-01-01', to: '2027-01-02' }));
  assert.throws(() => reportsQuerySchema.parse({ from: '2026-02-30', to: '2026-03-05' }));
  assert.throws(() => reportsQuerySchema.parse({ from: '11/01/2026' }));
});

test('reports query validates the project filter', () => {
  const projectId = '11111111-2222-4333-8444-555555555555';
  assert.equal(reportsQuerySchema.parse({ projectId }).projectId, projectId);
  assert.throws(() => reportsQuerySchema.parse({ projectId: 'not-a-uuid' }));
});
