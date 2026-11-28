export function canManageWorkspace(role) {
  return role === 'owner' || role === 'admin';
}

export function canManageTeam(role) {
  return canManageWorkspace(role);
}

// Mirrors backend team-permissions: owners grant any non-owner role,
// admins only member/viewer; ownership moves via transfer exclusively.
export function canAssignRole(actorRole, targetRole) {
  if (targetRole === 'owner') return false;
  if (actorRole === 'owner') return true;
  if (actorRole === 'admin') return targetRole === 'member' || targetRole === 'viewer';
  return false;
}

export function canManageMember(actorRole, actorUserId, member) {
  if (!canManageTeam(actorRole)) return false;
  if (member.userId === actorUserId) return false;
  if (member.role === 'owner') return false;
  if (actorRole === 'admin' && member.role === 'admin') return false;
  return true;
}

export function canTransferOwnership(role) {
  return role === 'owner';
}

export function canCreateProject(role) {
  return role === 'owner' || role === 'admin' || role === 'member';
}

// Owners/admins manage every project; other members manage only their own.
// Viewers are read-only, even for projects they created.
export function canManageProject(role, userId, project) {
  if (role === 'viewer') return false;
  return canManageWorkspace(role) || project.createdById === userId;
}

export function canCreateTask(role) {
  return canCreateProject(role);
}

// Owners/admins manage every task; other members manage tasks they created
// or are assigned to. Viewers are read-only.
export function canManageTask(role, userId, task) {
  if (role === 'viewer') return false;
  if (canManageWorkspace(role)) return true;
  return task.createdById === userId || task.assigneeId === userId;
}

export const roleLabels = {
  owner: 'Owner',
  admin: 'Admin',
  member: 'Member',
  viewer: 'Viewer',
};
