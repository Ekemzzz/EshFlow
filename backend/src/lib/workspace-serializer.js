export function toPublicWorkspace(workspace, role) {
  return {
    id: workspace.id,
    name: workspace.name,
    slug: workspace.slug,
    createdAt: workspace.createdAt,
    updatedAt: workspace.updatedAt,
    role,
  };
}

export function toPublicMember(member, counts = {}) {
  return {
    id: member.id,
    userId: member.userId,
    role: member.role,
    fullName: member.user.fullName,
    email: member.user.email,
    joinedAt: member.createdAt,
    activeTaskCount: counts.activeTaskCount ?? 0,
    doneTaskCount: counts.doneTaskCount ?? 0,
  };
}
