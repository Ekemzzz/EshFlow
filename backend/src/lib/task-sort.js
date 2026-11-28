const priorityRank = { urgent: 0, high: 1, medium: 2, low: 3 };

function compareDates(a, b) {
  const left = a ? new Date(a).getTime() : null;
  const right = b ? new Date(b).getTime() : null;
  if (left === null && right === null) return 0;
  if (left === null) return 1;
  if (right === null) return -1;
  return left - right;
}

// Sorting happens in memory because Postgres would order the priority enum
// alphabetically, and null deadlines must always sort last.
export function sortTasks(tasks, sort) {
  const sorted = [...tasks];
  switch (sort) {
    case 'dueDate':
      sorted.sort((a, b) => compareDates(a.dueDate, b.dueDate) || a.position - b.position);
      break;
    case 'priority':
      sorted.sort(
        (a, b) => priorityRank[a.priority] - priorityRank[b.priority] || a.position - b.position,
      );
      break;
    case 'createdAt':
      sorted.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
      break;
    default:
      sorted.sort((a, b) => a.position - b.position);
  }
  return sorted;
}
