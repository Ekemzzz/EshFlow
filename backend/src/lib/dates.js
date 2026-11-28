// Deadlines are calendar dates stored at UTC midnight. "Today" depends on the
// viewer's time zone, so overdue/upcoming comparisons happen on YYYY-MM-DD
// strings derived from the user's saved IANA zone instead of raw instants.
const DAY_MS = 24 * 60 * 60 * 1000;

export function todayInTimezone(timeZone, now = new Date()) {
  // en-CA formats as YYYY-MM-DD.
  return new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
}

export function parseDateOnly(value) {
  return new Date(`${value}T00:00:00.000Z`);
}

export function dateKey(value) {
  return value ? new Date(value).toISOString().slice(0, 10) : null;
}

export function addDays(value, days) {
  return new Date(parseDateOnly(value).getTime() + days * DAY_MS).toISOString().slice(0, 10);
}

export function isOverdueOn(dueDate, today) {
  const key = dateKey(dueDate);
  return key !== null && key < today;
}

export function daySpan(from, to) {
  return Math.round((parseDateOnly(to).getTime() - parseDateOnly(from).getTime()) / DAY_MS);
}

// Inclusive list of YYYY-MM-DD keys, used to zero-fill daily report buckets.
export function dateRangeKeys(from, to) {
  const keys = [];
  for (let cursor = from; cursor <= to; cursor = addDays(cursor, 1)) {
    keys.push(cursor);
  }
  return keys;
}
