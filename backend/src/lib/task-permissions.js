export function canCreateTask(role) {
  return role === 'owner' || role === 'admin' || role === 'member';
}

// Owners/admins manage every task; other members manage tasks they created
// or are assigned to. Viewers are read-only.
export function canManageTask(role, userId, task) {
  if (role === 'viewer') return false;
  if (role === 'owner' || role === 'admin') return true;
  return task.createdById === userId || task.assigneeId === userId;
}
