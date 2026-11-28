import { prisma } from '../config/database.js';
import { Prisma } from '../../generated/prisma/client.ts';
import { completionRate as percent } from '../lib/analytics.js';
import { addDays, dateRangeKeys, parseDateOnly, todayInTimezone } from '../lib/dates.js';

const priorityKeys = ['urgent', 'high', 'medium', 'low'];
const DEFAULT_RANGE_DAYS = 29;

function countMap(rows) {
  return new Map(rows.map((row) => [row.assigneeId, row._count._all]));
}

export async function getReports(workspaceId, userId, query) {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { timezone: true },
  });
  const today = todayInTimezone(user?.timezone ?? 'UTC');
  const to = query.to ?? today;
  const from = query.from ?? addDays(to, -DEFAULT_RANGE_DAYS);
  const rangeStart = parseDateOnly(from);
  const rangeEnd = parseDateOnly(addDays(to, 1));
  const todayStart = parseDateOnly(today);

  const projectScope = {
    workspaceId,
    archivedAt: null,
    ...(query.projectId ? { id: query.projectId } : {}),
  };
  const taskScope = { project: projectScope, archivedAt: null };
  const openScope = { ...taskScope, column: { isDone: false } };
  const doneScope = { ...taskScope, column: { isDone: true } };
  const overdueScope = { ...openScope, dueDate: { lt: todayStart } };
  const completedInWindow = { ...doneScope, completedAt: { gte: rangeStart, lt: rangeEnd } };

  const projectFilter = query.projectId
    ? Prisma.sql`AND t."project_id" = ${query.projectId}::uuid`
    : Prisma.empty;

  const [
    totalTasks,
    completedTasks,
    overdueTasks,
    unassignedOpenTasks,
    priorityRows,
    columnRows,
    columns,
    completionRows,
    completedByMember,
    openByMember,
    overdueByMember,
    members,
    projects,
    projectTotals,
    projectDones,
    projectOverdues,
  ] = await Promise.all([
    prisma.task.count({ where: taskScope }),
    prisma.task.count({ where: doneScope }),
    prisma.task.count({ where: overdueScope }),
    prisma.task.count({ where: { ...openScope, assigneeId: null } }),
    prisma.task.groupBy({ by: ['priority'], where: openScope, _count: { _all: true } }),
    prisma.task.groupBy({ by: ['columnId'], where: taskScope, _count: { _all: true } }),
    prisma.boardColumn.findMany({
      where: { project: projectScope },
      select: { id: true, name: true, isDone: true, position: true },
    }),
    // Daily completion buckets aggregated in PostgreSQL, zero-filled in JS.
    prisma.$queryRaw`
      SELECT to_char(date_trunc('day', t."completed_at"), 'YYYY-MM-DD') AS day,
             COUNT(*)::int AS count
      FROM "tasks" t
      JOIN "projects" p ON p."id" = t."project_id"
      JOIN "board_columns" c ON c."id" = t."column_id" AND c."is_done" = true
      WHERE p."workspace_id" = ${workspaceId}::uuid
        AND p."archived_at" IS NULL
        AND t."archived_at" IS NULL
        AND t."completed_at" IS NOT NULL
        AND t."completed_at" >= ${rangeStart}
        AND t."completed_at" < ${rangeEnd}
        ${projectFilter}
      GROUP BY 1
      ORDER BY 1
    `,
    prisma.task.groupBy({
      by: ['assigneeId'],
      where: completedInWindow,
      _count: { _all: true },
    }),
    prisma.task.groupBy({ by: ['assigneeId'], where: openScope, _count: { _all: true } }),
    prisma.task.groupBy({ by: ['assigneeId'], where: overdueScope, _count: { _all: true } }),
    prisma.workspaceMember.findMany({
      where: { workspaceId },
      select: { userId: true, user: { select: { fullName: true } } },
    }),
    prisma.project.findMany({
      where: projectScope,
      select: { id: true, name: true, dueDate: true },
      orderBy: { createdAt: 'desc' },
    }),
    prisma.task.groupBy({ by: ['projectId'], where: taskScope, _count: { _all: true } }),
    prisma.task.groupBy({ by: ['projectId'], where: doneScope, _count: { _all: true } }),
    prisma.task.groupBy({ by: ['projectId'], where: overdueScope, _count: { _all: true } }),
  ]);

  const byPriority = Object.fromEntries(priorityKeys.map((key) => [key, 0]));
  priorityRows.forEach((row) => {
    byPriority[row.priority] = row._count._all;
  });

  // Columns are per-project; without a project filter, merge same-named
  // columns across projects and keep done columns last.
  const columnMeta = new Map(columns.map((column) => [column.id, column]));
  const byName = new Map();
  columnRows.forEach((row) => {
    const meta = columnMeta.get(row.columnId);
    if (!meta) return;
    const entry = byName.get(meta.name) ?? {
      name: meta.name,
      isDone: meta.isDone,
      count: 0,
      position: meta.position,
    };
    entry.count += row._count._all;
    entry.position = Math.min(entry.position, meta.position);
    byName.set(meta.name, entry);
  });
  const byColumn = [...byName.values()].sort(
    (a, b) => Number(a.isDone) - Number(b.isDone) || a.position - b.position,
  );

  const completionsByDay = new Map(completionRows.map((row) => [row.day, row.count]));
  const completedOverTime = dateRangeKeys(from, to).map((date) => ({
    date,
    count: completionsByDay.get(date) ?? 0,
  }));
  const completedInRange = completedOverTime.reduce((sum, bucket) => sum + bucket.count, 0);

  const completedCounts = countMap(completedByMember);
  const openCounts = countMap(openByMember);
  const overdueCounts = countMap(overdueByMember);
  const memberStats = members
    .map((member) => ({
      userId: member.userId,
      fullName: member.user.fullName,
      completedInRange: completedCounts.get(member.userId) ?? 0,
      openTasks: openCounts.get(member.userId) ?? 0,
      overdueTasks: overdueCounts.get(member.userId) ?? 0,
    }))
    .sort(
      (a, b) => b.completedInRange - a.completedInRange || a.fullName.localeCompare(b.fullName),
    );

  const projectStats = projects.map((project) => ({
    id: project.id,
    name: project.name,
    dueDate: project.dueDate,
    totalTasks: 0,
    doneTasks: 0,
    overdueTasks: 0,
  }));
  const statsIndex = new Map(projectStats.map((stat) => [stat.id, stat]));
  projectTotals.forEach((row) => {
    statsIndex.get(row.projectId).totalTasks = row._count._all;
  });
  projectDones.forEach((row) => {
    statsIndex.get(row.projectId).doneTasks = row._count._all;
  });
  projectOverdues.forEach((row) => {
    statsIndex.get(row.projectId).overdueTasks = row._count._all;
  });
  const projectSummaries = projectStats.map((stat) => ({
    ...stat,
    openTasks: stat.totalTasks - stat.doneTasks,
    completionRate: percent(stat.doneTasks, stat.totalTasks),
  }));

  return {
    today,
    range: { from, to },
    projectId: query.projectId ?? null,
    summary: {
      totalTasks,
      openTasks: totalTasks - completedTasks,
      completedTasks,
      overdueTasks,
      unassignedOpenTasks,
      completionRate: percent(completedTasks, totalTasks),
      completedInRange,
    },
    byColumn: byColumn.map(({ name, isDone, count }) => ({ name, isDone, count })),
    byPriority,
    completedOverTime,
    members: memberStats,
    projects: projectSummaries,
  };
}
