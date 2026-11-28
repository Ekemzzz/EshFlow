import { describe, expect, it } from 'vitest';
import { daysBetween, monthBounds, monthGridRange, monthLabel, shiftMonth } from './calendar-utils';

describe('month arithmetic in pure UTC', () => {
  it('shifts across year boundaries in both directions', () => {
    expect(shiftMonth(2026, 11, 1)).toEqual({ year: 2027, month: 0 });
    expect(shiftMonth(2026, 0, -1)).toEqual({ year: 2025, month: 11 });
    expect(shiftMonth(2026, 5, 0)).toEqual({ year: 2026, month: 5 });
  });

  it('bounds include leap days correctly', () => {
    expect(monthBounds(2026, 1)).toEqual({ from: '2026-02-01', to: '2026-02-28' });
    expect(monthBounds(2024, 1)).toEqual({ from: '2024-02-01', to: '2024-02-29' });
    expect(monthBounds(2026, 0)).toEqual({ from: '2026-01-01', to: '2026-01-31' });
  });

  it('names months without drifting with the host zone', () => {
    expect(monthLabel(2026, 0)).toBe('January 2026');
    expect(monthLabel(2026, 10)).toBe('November 2026');
  });
});

describe('grid and agenda helpers', () => {
  it('grids always start on a Monday and end on the following Sunday', () => {
    const { from, to } = monthGridRange(2026, 10); // November 2026
    expect(new Date(`${from}T00:00:00Z`).getUTCDay()).toBe(1);
    expect(new Date(`${to}T00:00:00Z`).getUTCDay()).toBe(0);
    expect(from <= '2026-11-01').toBe(true);
    expect(to >= '2026-11-30').toBe(true);
  });

  it('daysBetween enumerates inclusive ranges across months', () => {
    expect(daysBetween('2026-11-30', '2026-12-02')).toEqual([
      '2026-11-30',
      '2026-12-01',
      '2026-12-02',
    ]);
    expect(daysBetween('2026-11-19', '2026-11-19')).toEqual(['2026-11-19']);
    expect(daysBetween('2026-12-02', '2026-11-19')).toEqual([]);
  });
});
