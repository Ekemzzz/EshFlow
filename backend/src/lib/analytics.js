// Shared analytics helpers used by dashboard deltas and reports summaries.

// Percentage change from a previous value. A zero baseline is ambiguous, so:
// 0 -> 0 stays 0, and 0 -> anything positive reads as a full (+100%) gain.
export function percentChange(current, previous) {
  if (previous === 0) return current > 0 ? 100 : 0;
  return Math.round(((current - previous) / previous) * 100);
}

// Completion share as an integer percentage; empty populations report 0.
export function completionRate(completed, total) {
  if (total <= 0) return 0;
  return Math.round((completed / total) * 100);
}
