import { prisma } from '../config/database.js';
import { percentChange } from '../lib/analytics.js';
import { addDays, dateKey, dateRangeKeys, parseDateOnly, todayInTimezone } from '../lib/dates.js';
import { toPublicTask } from '../lib/task-serializer.js';
import { sortTasks } from '../lib/task-sort.js';
import { listProjects } from './project.service.js';
import { getWorkspaceActivity } from './workspace.service.js';

const priorityKeys = ['urgent', 'high', 'medium', 'low'];
const UPCOMING_DAYS = 7;
const UPCOMING_LIMIT = 12;
const MY_TASKS_LIMIT = 20;
const TREND_DAYS = 6;
const PREVIEW_TASKS_PER_COLUMN = 4;

export async function getDashboard(workspaceId, userId) {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { timezone: true },
  });
  const today = todayInTimezone(user?.timezone ?? 'UTC');
  const todayStart = parseDateOnly(today);
  const horizon = parseDateOnly(addDays(today, UPCOMING_DAYS));
  const monthStart = parseDateOnly(`${today.slice(0, 7)}-01`);
  const previousMonthStart = new Date(monthStart);
  previousMonthStart.setUTCMonth(previousMonthStart.getUTCMonth() - 1);
  const cutoff = parseDateOnly(addDays(today, -30));
  const trendStart = parseDateOnly(addDays(today, -TREND_DAYS));

  const projectScope = { project: { workspaceId } };
  const liveScope = { ...projectScope, archivedAt: null };
  const openScope = { ...liveScope, column: { isDone: false } };
  const overdueScope = { ...openScope, dueDate: { lt: todayStart } };
  const upcomingWindow = { gte: todayStart, lte: horizon };
  const existedAtCutoff = { createdAt: { lt: cutoff } };
  const liveAtCutoff = { OR: [{ archivedAt: null }, { archivedAt: { gte: cutoff } }] };
  const openAtCutoff = { OR: [{ completedAt: null }, { completedAt: { gte: cutoff } }] };

  const [
    totalProjects,
    activeTasks,
    completedTasks,
    overdueTasks,
    myOpenTasks,
    archivedTasks,
    priorityRows,
    projects,
    upcomingTasks,
    upcomingMilestones,
    myTaskRows,
    activity,
    completedThisMonth,
    completedLastMonth,
    projectsPrev,
    openPrev,
    members,
    membersPrev,
    activeMemberRows,
    columnRows,
    columns,
    openByMember,
    overdueByMember,
    trendRows,
    openByProject,
  ] = await Promise.all([
    prisma.project.count({ where: { workspaceId, archivedAt: null } }),
    prisma.task.count({ where: openScope }),
    prisma.task.count({ where: { ...liveScope, column: { isDone: true } } }),
    prisma.task.count({ where: overdueScope }),
    prisma.task.count({ where: { ...openScope, assigneeId: userId } }),
    prisma.task.count({ where: { ...projectScope, archivedAt: { not: null } } }),
    prisma.task.groupBy({ by: ['priority'], where: openScope, _count: { _all: true } }),
    listProjects(workspaceId, { status: 'active' }),
    prisma.task.findMany({
      where: { ...openScope, dueDate: upcomingWindow },
      include: { project: true, assignee: true },
      orderBy: { dueDate: 'asc' },
      take: UPCOMING_LIMIT,
    }),
    prisma.milestone.findMany({
      where: {
        project: { workspaceId, archivedAt: null },
        completedAt: null,
        dueDate: upcomingWindow,
      },
      include: { project: true },
      orderBy: { dueDate: 'asc' },
      take: UPCOMING_LIMIT,
    }),
    prisma.task.findMany({
      where: { ...openScope, assigneeId: userId },
      include: { project: true, column: true },
      take: 50,
    }),
    getWorkspaceActivity(workspaceId),
    prisma.task.count({
      where: { ...liveScope, completedAt: { gte: monthStart } },
    }),
    prisma.task.count({
      where: { ...liveScope, completedAt: { gte: previousMonthStart, lt: monthStart } },
    }),
    prisma.project.count({
      where: { workspaceId, ...existedAtCutoff, ...liveAtCutoff },
    }),
    prisma.task.count({
      where: { ...projectScope, ...existedAtCutoff, AND: [liveAtCutoff, openAtCutoff] },
    }),
    prisma.workspaceMember.findMany({
      where: { workspaceId },
      select: { userId: true, role: true, user: { select: { fullName: true } } },
      orderBy: { createdAt: 'asc' },
    }),
    prisma.workspaceMember.count({ where: { workspaceId, ...existedAtCutoff } }),
    prisma.activity.groupBy({
      by: ['userId'],
      where: { workspaceId, createdAt: { gte: monthStart } },
    }),
    prisma.task.groupBy({ by: ['columnId'], where: liveScope, _count: { _all: true } }),
    prisma.boardColumn.findMany({
      where: { project: { workspaceId, archivedAt: null } },
      select: { id: true, projectId: true, name: true, isDone: true, position: true },
    }),
    prisma.task.groupBy({ by: ['assigneeId'], where: openScope, _count: { _all: true } }),
    prisma.task.groupBy({ by: ['assigneeId'], where: overdueScope, _count: { _all: true } }),
    prisma.task.findMany({
      where: {
        ...liveScope,
        OR: [{ createdAt: { gte: trendStart } }, { completedAt: { gte: trendStart } }],
      },
      select: { createdAt: true, completedAt: true },
    }),
    prisma.task.groupBy({ by: ['projectId'], where: openScope, _count: { _all: true } }),
  ]);

  const upcomingDeadlines = [
    ...upcomingTasks.map((task) => ({
      kind: 'task',
      id: task.id,
      title: task.title,
      dueDate: task.dueDate,
      projectId: task.projectId,
      projectName: task.project.name,
      priority: task.priority,
      assigneeName: task.assignee?.fullName ?? null,
    })),
    ...upcomingMilestones.map((milestone) => ({
      kind: 'milestone',
      id: milestone.id,
      title: milestone.title,
      dueDate: milestone.dueDate,
      projectId: milestone.projectId,
      projectName: milestone.project.name,
    })),
    ...projects
      .filter(
        (project) => project.dueDate && dateKey(project.dueDate) <= addDays(today, UPCOMING_DAYS),
      )
      .map((project) => ({
        kind: 'project',
        id: project.id,
        title: project.name,
        dueDate: project.dueDate,
        projectId: project.id,
        projectName: project.name,
      })),
  ]
    .sort((a, b) => dateKey(a.dueDate).localeCompare(dateKey(b.dueDate)))
    .slice(0, UPCOMING_LIMIT);

  const tasksByPriority = Object.fromEntries(priorityKeys.map((key) => [key, 0]));
  priorityRows.forEach((row) => {
    tasksByPriority[row.priority] = row._count._all;
  });

  const myTasks = sortTasks(myTaskRows, 'dueDate')
    .slice(0, MY_TASKS_LIMIT)
    .map((task) => ({
      ...toPublicTask(task),
      projectName: task.project.name,
      columnName: task.column.name,
    }));

  // Donut split: same-named columns merge across projects, done columns last.
  const columnCounts = new Map(columnRows.map((row) => [row.columnId, row._count._all]));
  const byName = new Map();
  columns.forEach((column) => {
    const entry = byName.get(column.name) ?? {
      name: column.name,
      isDone: column.isDone,
      count: 0,
      position: column.position,
    };
    entry.count += columnCounts.get(column.id) ?? 0;
    entry.position = Math.min(entry.position, column.position);
    byName.set(column.name, entry);
  });
  const tasksByColumn = [...byName.values()]
    .sort((a, b) => Number(a.isDone) - Number(b.isDone) || a.position - b.position)
    .map(({ name, isDone, count }) => ({ name, isDone, count }));

  const openCounts = new Map(openByMember.map((row) => [row.assigneeId, row._count._all]));
  const overdueCounts = new Map(overdueByMember.map((row) => [row.assigneeId, row._count._all]));
  const team = members.map((member) => ({
    userId: member.userId,
    fullName: member.user.fullName,
    role: member.role,
    openTasks: openCounts.get(member.userId) ?? 0,
    overdueTasks: overdueCounts.get(member.userId) ?? 0,
  }));

  const createdPerDay = new Map();
  const completedPerDay = new Map();
  trendRows.forEach((row) => {
    if (row.createdAt >= trendStart) {
      const key = dateKey(row.createdAt);
      createdPerDay.set(key, (createdPerDay.get(key) ?? 0) + 1);
    }
    if (row.completedAt && row.completedAt >= trendStart) {
      const key = dateKey(row.completedAt);
      completedPerDay.set(key, (completedPerDay.get(key) ?? 0) + 1);
    }
  });
  const activityTrend = dateRangeKeys(addDays(today, -TREND_DAYS), today).map((date) => ({
    date,
    created: createdPerDay.get(date) ?? 0,
    completed: completedPerDay.get(date) ?? 0,
  }));

  // Kanban preview: the active project carrying the most open tasks.
  let boardPreview = null;
  const busiest = openByProject.reduce(
    (best, row) => (row._count._all > (best?._count._all ?? 0) ? row : best),
    null,
  );
  const previewProject = busiest
    ? projects.find((project) => project.id === busiest.projectId)
    : null;
  if (previewProject) {
    const previewColumns = columns
      .filter((column) => column.projectId === previewProject.id)
      .sort((a, b) => a.position - b.position);
    const previewTasks = await prisma.task.findMany({
      where: { projectId: previewProject.id, archivedAt: null },
      include: { assignee: true },
      orderBy: { position: 'asc' },
      take: previewColumns.length * PREVIEW_TASKS_PER_COLUMN + previewColumns.length,
    });
    boardPreview = {
      project: { id: previewProject.id, name: previewProject.name },
      columns: previewColumns.map((column) => ({
        id: column.id,
        name: column.name,
        isDone: column.isDone,
        count: columnCounts.get(column.id) ?? 0,
        tasks: previewTasks
          .filter((task) => task.columnId === column.id)
          .slice(0, PREVIEW_TASKS_PER_COLUMN)
          .map((task) => ({
            id: task.id,
            title: task.title,
            priority: task.priority,
            dueDate: task.dueDate,
            assigneeName: task.assignee?.fullName ?? null,
          })),
      })),
    };
  }

  return {
    today,
    metrics: { totalProjects, activeTasks, completedTasks, overdueTasks, myOpenTasks },
    deltas: {
      projects: {
        current: totalProjects,
        previous: projectsPrev,
        percentChange: percentChange(totalProjects, projectsPrev),
      },
      completed: {
        current: completedThisMonth,
        previous: completedLastMonth,
        percentChange: percentChange(completedThisMonth, completedLastMonth),
      },
      open: {
        current: activeTasks,
        previous: openPrev,
        percentChange: percentChange(activeTasks, openPrev),
      },
      members: {
        current: members.length,
        previous: membersPrev,
        percentChange: percentChange(members.length, membersPrev),
        activeThisMonth: activeMemberRows.length,
      },
    },
    projects,
    upcomingDeadlines,
    myTasks,
    recentActivity: activity.slice(0, 10),
    tasksByPriority,
    tasksByStatus: { open: activeTasks, done: completedTasks, archived: archivedTasks },
    tasksByColumn,
    team,
    activityTrend,
    boardPreview,
  };
}
