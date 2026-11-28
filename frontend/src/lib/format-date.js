export function formatDate(value, { withTime = false } = {}) {
  return new Intl.DateTimeFormat('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    ...(withTime ? { hour: '2-digit', minute: '2-digit' } : {}),
  }).format(new Date(value));
}

// Deadlines are calendar dates (stored at UTC midnight), so overdue checks
// compare YYYY-MM-DD keys against "today" in the relevant time zone.
export function dateKey(value) {
  return value ? new Date(value).toISOString().slice(0, 10) : null;
}

export function todayString(timeZone) {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
}

export function isOverdue(dueDate, today = todayString()) {
  const key = dateKey(dueDate);
  return key !== null && key < today;
}

export function isDueSoon(dueDate, days = 3, today = todayString()) {
  const key = dateKey(dueDate);
  if (!key || key < today) return false;
  const horizon = new Date(`${today}T00:00:00Z`);
  horizon.setUTCDate(horizon.getUTCDate() + days);
  return key <= horizon.toISOString().slice(0, 10);
}
