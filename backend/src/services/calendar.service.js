import { prisma } from '../config/database.js';
import { addDays, parseDateOnly, todayInTimezone } from '../lib/dates.js';
import { toPublicMilestone } from '../lib/milestone-serializer.js';
import { toPublicTask } from '../lib/task-serializer.js';

// Range reads for the month/agenda views. Dates are calendar dates, so the
// range is inclusive on both ends and independent of the viewer's clock; the
// response also carries "today" in the viewer's zone for overdue markers.
export async function getCalendar(workspaceId, userId, query) {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { timezone: true },
  });
  const today = todayInTimezone(user?.timezone ?? 'UTC');
  const from = parseDateOnly(query.from);
  const toExclusive = parseDateOnly(addDays(query.to, 1));
  const dueWindow = { gte: from, lt: toExclusive };
  const projectScope = {
    workspaceId,
    archivedAt: null,
    ...(query.projectId ? { id: query.projectId } : {}),
  };

  const taskWhere = {
    project: projectScope,
    archivedAt: null,
    dueDate: dueWindow,
    ...(query.includeCompleted ? {} : { column: { isDone: false } }),
  };
  if (query.assigneeId === 'unassigned') taskWhere.assigneeId = null;
  else if (query.assigneeId) taskWhere.assigneeId = query.assigneeId;

  const tasks = await prisma.task.findMany({
    where: taskWhere,
    include: { project: true, assignee: true, column: true },
    orderBy: { dueDate: 'asc' },
  });

  // Milestones and project deadlines are workspace-level items; they drop out
  // when filtering by a specific assignee.
  const skipProjectItems = Boolean(query.assigneeId);
  const [milestones, projects] = await Promise.all([
    skipProjectItems
      ? []
      : prisma.milestone.findMany({
          where: {
            project: projectScope,
            dueDate: dueWindow,
            ...(query.includeCompleted ? {} : { completedAt: null }),
          },
          include: { project: true },
          orderBy: { dueDate: 'asc' },
        }),
    skipProjectItems
      ? []
      : prisma.project.findMany({
          where: { ...projectScope, dueDate: dueWindow },
          orderBy: { dueDate: 'asc' },
        }),
  ]);

  return {
    today,
    range: { from: query.from, to: query.to },
    tasks: tasks.map((task) => ({
      ...toPublicTask(task),
      projectName: task.project.name,
      columnName: task.column.name,
      isDone: task.column.isDone,
    })),
    milestones: milestones.map((milestone) => ({
      ...toPublicMilestone(milestone),
      projectName: milestone.project.name,
    })),
    projects: projects.map((project) => ({
      id: project.id,
      name: project.name,
      dueDate: project.dueDate,
    })),
  };
}
