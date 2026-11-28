// Pure UTC date-key helpers so the grid never drifts with the browser zone.
const DAY_MS = 24 * 60 * 60 * 1000;

function key(date) {
  return date.toISOString().slice(0, 10);
}

export function shiftMonth(year, month, delta) {
  const shifted = new Date(Date.UTC(year, month + delta, 1));
  return { year: shifted.getUTCFullYear(), month: shifted.getUTCMonth() };
}

export function monthBounds(year, month) {
  return {
    from: key(new Date(Date.UTC(year, month, 1))),
    to: key(new Date(Date.UTC(year, month + 1, 0))),
  };
}

// Monday-first grid covering the whole month (5 or 6 full weeks).
export function monthGridRange(year, month) {
  const first = new Date(Date.UTC(year, month, 1));
  const last = new Date(Date.UTC(year, month + 1, 0));
  const startOffset = (first.getUTCDay() + 6) % 7;
  const endOffset = 6 - ((last.getUTCDay() + 6) % 7);
  const start = new Date(first.getTime() - startOffset * DAY_MS);
  const end = new Date(last.getTime() + endOffset * DAY_MS);
  return { from: key(start), to: key(end) };
}

export function daysBetween(from, to) {
  const days = [];
  let cursor = new Date(`${from}T00:00:00Z`).getTime();
  const end = new Date(`${to}T00:00:00Z`).getTime();
  while (cursor <= end) {
    days.push(new Date(cursor).toISOString().slice(0, 10));
    cursor += DAY_MS;
  }
  return days;
}

export function monthLabel(year, month) {
  return new Intl.DateTimeFormat('en-GB', {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(Date.UTC(year, month, 1)));
}
