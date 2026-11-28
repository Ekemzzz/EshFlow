// Team-management rules. The frontend mirrors these in
// features/workspaces/permissions.js; the backend stays authoritative.
export function canManageTeam(role) {
  return role === 'owner' || role === 'admin';
}

// Owners may grant any non-owner role; admins may only grant member/viewer.
// Ownership moves exclusively through the transfer-ownership endpoint.
export function canAssignRole(actorRole, targetRole) {
  if (targetRole === 'owner') return false;
  if (actorRole === 'owner') return true;
  if (actorRole === 'admin') return targetRole === 'member' || targetRole === 'viewer';
  return false;
}

// Nobody manages themselves here, and the owner is untouchable so the final
// owner can never be demoted or removed by accident. Admins manage only
// members and viewers, never other admins.
export function canManageMember(actorRole, actorUserId, member) {
  if (!canManageTeam(actorRole)) return false;
  if (member.userId === actorUserId) return false;
  if (member.role === 'owner') return false;
  if (actorRole === 'admin' && member.role === 'admin') return false;
  return true;
}
