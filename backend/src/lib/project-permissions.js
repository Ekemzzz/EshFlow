export function canCreateProject(role) {
  return role === 'owner' || role === 'admin' || role === 'member';
}

// Workspace owners/admins manage every project; other members manage only
// the projects they created. Viewers are read-only, even for their own work.
export function canManageProject(role, userId, project) {
  if (role === 'viewer') return false;
  return role === 'owner' || role === 'admin' || project.createdById === userId;
}
