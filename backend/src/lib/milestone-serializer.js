export function toPublicMilestone(milestone) {
  return {
    id: milestone.id,
    projectId: milestone.projectId,
    title: milestone.title,
    description: milestone.description,
    dueDate: milestone.dueDate,
    completedAt: milestone.completedAt,
    createdById: milestone.createdById,
    createdByName: milestone.createdBy?.fullName ?? null,
    createdAt: milestone.createdAt,
    updatedAt: milestone.updatedAt,
  };
}
