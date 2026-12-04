import { randomUUID } from 'node:crypto';
import { prisma } from '../config/database.js';
import { env } from '../config/env.js';
import { addDays, dateKey, parseDateOnly } from './dates.js';
import { getReports } from '../services/reports.service.js';

// Everything the assistant can do lives here. The model never touches Prisma:
// it names things the way a person does ("Q1 launch", "Aniefon", "Friday") and
// these resolvers turn those names into ids, or report that the name was not
// safe to guess at. Read tools answer questions; the two propose tools hand
// back an action for the user to confirm, which is then applied through the
// ordinary task endpoints.

const MAX_TEXT = 160;
const MAX_TOOL_ROUNDS = 4;

export const PROPOSAL_TOOLS = new Set(['propose_create_task', 'propose_move_task']);

function trim(value) {
  if (typeof value !== 'string') return value;
  return value.length > MAX_TEXT ? `${value.slice(0, MAX_TEXT)}…` : value;
}

function fold(value) {
  return typeof value === 'string' ? value.trim().toLowerCase() : '';
}

// Exact match wins, then a one-sided substring match. Anything that could mean
// two rows comes back ambiguous so the assistant asks instead of guessing.
export function matchByName(candidates, wanted, nameOf = (item) => item.name) {
  const needle = fold(wanted);
  if (!needle) return { status: 'missing', options: candidates };

  const exact = candidates.filter((item) => nameOf(item) === needle);
  if (exact.length === 1) return { status: 'resolved', item: exact[0] };
  if (exact.length > 1) return { status: 'ambiguous', options: exact };

  const partial = candidates.filter(
    (item) => nameOf(item).includes(needle) || needle.includes(nameOf(item)),
  );
  if (partial.length === 1) return { status: 'resolved', item: partial[0], partial: true };
  if (partial.length > 1) return { status: 'ambiguous', options: partial };

  return { status: 'unknown', options: candidates };
}

export function normalisePriority(value) {
  const needle = fold(value);
  if (!needle) return null;
  if (['urgent', 'asap', 'critical', 'highest', 'blocker'].includes(needle)) return 'urgent';
  if (['high', 'important', 'hurry', 'soon'].includes(needle)) return 'high';
  if (['medium', 'med', 'normal', 'default', 'moderate'].includes(needle)) return 'medium';
  if (['low', 'whenever', 'someday', 'backlog', 'nice to have'].includes(needle)) return 'low';
  return null;
}

const weekdayIndexes = {
  sun: 0,
  sunday: 0,
  mon: 1,
  monday: 1,
  tue: 2,
  tues: 2,
  tuesday: 2,
  wed: 3,
  weds: 3,
  wednesday: 3,
  thu: 4,
  thur: 4,
  thurs: 4,
  thursday: 4,
  fri: 5,
  friday: 5,
  sat: 6,
  saturday: 6,
};

// Relative dates are resolved here, against the viewer's own today, and always
// land on a UTC-midnight calendar date like every other dueDate in the system.
export function resolveDueDate(value, today) {
  if (value === null || value === undefined || value === '') return null;
  const text = String(value).trim().toLowerCase();

  if (/^\d{4}-\d{2}-\d{2}$/.test(text)) return text;

  if (text === 'today') return today;
  if (text === 'tomorrow' || text === 'tmr' || text === 'tmrw') return addDays(today, 1);
  if (text === 'next week' || text === 'nextweek') return addDays(today, 7);
  if (text === 'next month') {
    const date = parseDateOnly(today);
    const monthEnd = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 2, 0));
    return monthEnd.toISOString().slice(0, 10);
  }

  const inDays = text.match(/^in\s+(\d{1,3})\s+days?$/);
  if (inDays) return addDays(today, Number(inDays[1]));

  const daysFromNow = text.match(/^(\d{1,3})\s+days?\s+from\s+now$/);
  if (daysFromNow) return addDays(today, Number(daysFromNow[1]));

  const weekday = weekdayIndexes[text.replace(/^(next|this|on)\s+/, '')];
  if (weekday !== undefined) {
    const current = parseDateOnly(today).getUTCDay();
    const delta = (weekday - current + 7) % 7 || 7;
    return addDays(today, delta);
  }

  return { error: 'unrecognised', value: text };
}

export function defaultColumn(columns) {
  const open = columns.filter((column) => !column.isDone);
  const pool = open.length ? open : columns;
  return [...pool].sort((a, b) => a.position - b.position)[0] ?? null;
}

function ambiguityOutput(kind, options) {
  return {
    status: 'ambiguous',
    message: `Several ${kind} match. Ask the user which one they mean before proposing again.`,
    options: options.slice(0, 12).map((option) => option.name ?? option.fullName ?? option.title),
  };
}

export function createToolRunner({ workspaceId, userId, today, workspaceName }) {
  async function loadProjects() {
    return prisma.project.findMany({
      where: { workspaceId, archivedAt: null },
      select: { id: true, name: true, dueDate: true },
      orderBy: { createdAt: 'desc' },
    });
  }

  async function loadColumns(projectId) {
    return prisma.boardColumn.findMany({
      where: { projectId },
      select: { id: true, name: true, isDone: true, position: true },
      orderBy: { position: 'asc' },
    });
  }

  async function loadMembers() {
    return prisma.workspaceMember.findMany({
      where: { workspaceId },
      select: { userId: true, role: true, user: { select: { fullName: true } } },
      orderBy: { user: { fullName: 'asc' } },
    });
  }

  const tools = {
    async list_projects() {
      const projects = await loadProjects();
      const [totals, dones, overdues] = await Promise.all([
        prisma.task.groupBy({
          by: ['projectId'],
          where: { project: { workspaceId, archivedAt: null }, archivedAt: null },
          _count: { _all: true },
        }),
        prisma.task.groupBy({
          by: ['projectId'],
          where: {
            project: { workspaceId, archivedAt: null },
            archivedAt: null,
            column: { isDone: true },
          },
          _count: { _all: true },
        }),
        prisma.task.groupBy({
          by: ['projectId'],
          where: {
            project: { workspaceId, archivedAt: null },
            archivedAt: null,
            column: { isDone: false },
            dueDate: { lt: parseDateOnly(today) },
          },
          _count: { _all: true },
        }),
      ]);

      const index = (rows) => new Map(rows.map((row) => [row.projectId, row._count._all]));
      const totalOf = index(totals);
      const doneOf = index(dones);
      const overdueOf = index(overdues);

      return {
        workspace: workspaceName,
        today,
        projects: projects.map((project) => ({
          name: project.name,
          dueDate: dateKey(project.dueDate),
          openTasks: (totalOf.get(project.id) ?? 0) - (doneOf.get(project.id) ?? 0),
          doneTasks: doneOf.get(project.id) ?? 0,
          overdueTasks: overdueOf.get(project.id) ?? 0,
        })),
      };
    },

    async list_members() {
      const members = await loadMembers();
      return {
        members: members.map((member) => ({
          name: member.user.fullName,
          role: member.role,
        })),
      };
    },

    async search_tasks(args) {
      const where = { project: { workspaceId, archivedAt: null }, archivedAt: null };

      if (args.projectName) {
        const projects = await loadProjects();
        const match = matchByName(projects, args.projectName, (item) => fold(item.name));
        if (match.status !== 'resolved') return ambiguityOutput('projects', match.options ?? []);
        where.project.id = match.item.id;
      }

      if (args.assigneeName) {
        const members = await loadMembers();
        const byName = members.map((member) => ({
          ...member,
          name: fold(member.user.fullName),
        }));
        const match = matchByName(byName, args.assigneeName, (item) => item.name);
        if (match.status !== 'resolved') {
          return ambiguityOutput(
            'members',
            (match.options ?? []).map((o) => o.user.fullName),
          );
        }
        where.assigneeId = match.item.userId;
      }

      if (args.status === 'open') where.column = { isDone: false };
      if (args.status === 'done') where.column = { isDone: true };
      if (args.dueAfter) where.dueDate = { gte: parseDateOnly(String(args.dueAfter)) };
      if (args.dueBefore) {
        where.dueDate = { ...(where.dueDate ?? {}), lte: parseDateOnly(String(args.dueBefore)) };
      }
      if (args.query) {
        where.title = { contains: String(args.query), mode: 'insensitive' };
      }

      const limit = Math.min(
        env.AI_MAX_CONTEXT_TASKS,
        Number.isInteger(args.limit) ? args.limit : 40,
      );

      const tasks = await prisma.task.findMany({
        where,
        select: {
          id: true,
          title: true,
          description: true,
          priority: true,
          dueDate: true,
          completedAt: true,
          column: { select: { name: true, isDone: true } },
          assignee: { select: { fullName: true } },
          project: { select: { name: true } },
        },
        orderBy: [{ dueDate: 'asc' }, { createdAt: 'desc' }],
        take: limit,
      });

      return {
        today,
        count: tasks.length,
        truncated: tasks.length === limit,
        tasks: tasks.map((task) => ({
          title: task.title,
          project: task.project.name,
          column: task.column.name,
          isDone: task.column.isDone,
          priority: task.priority,
          dueDate: dateKey(task.dueDate),
          overdue:
            !task.column.isDone && dateKey(task.dueDate) !== null && dateKey(task.dueDate) < today,
          assignee: task.assignee?.fullName ?? null,
          completedAt: dateKey(task.completedAt),
          description: trim(task.description),
        })),
      };
    },

    async project_summary(args) {
      const projects = await loadProjects();
      const match = matchByName(projects, args.projectName, (item) => fold(item.name));
      if (match.status !== 'resolved') return ambiguityOutput('projects', match.options ?? []);

      const reports = await getReports(workspaceId, userId, { projectId: match.item.id });
      return {
        project: match.item.name,
        today: reports.today,
        range: reports.range,
        summary: reports.summary,
        byColumn: reports.byColumn,
        byPriority: reports.byPriority,
        busiestMembers: reports.members.slice(0, 5),
      };
    },

    async propose_create_task(args) {
      const title = typeof args.title === 'string' ? args.title.trim() : '';
      if (!title || title.length > 200) {
        return { status: 'rejected', message: 'A task needs a title of 1 to 200 characters.' };
      }

      const projects = await loadProjects();
      const projectMatch = matchByName(projects, args.projectName, (item) => fold(item.name));
      const project = projectMatch.status === 'resolved' ? projectMatch.item : null;

      const unresolved = [];
      // Ids belong on the card, never in the model's context: the options let
      // the user pick a different row without the assistant having to re-resolve
      // anything, and the model only ever sees the names in `output`.
      const options = { projects: projects.map((item) => ({ id: item.id, name: item.name })) };

      let column = null;
      let columns;
      if (project) {
        columns = await loadColumns(project.id);
        if (args.columnName) {
          const columnMatch = matchByName(columns, args.columnName, (item) => fold(item.name));
          if (columnMatch.status === 'resolved') column = columnMatch.item;
        } else {
          column = defaultColumn(columns);
        }
        options.columns = columns.map((item) => ({ id: item.id, name: item.name }));
        if (!column) unresolved.push('column');
      } else {
        unresolved.push('project');
      }

      let assignee = null;
      if (args.assigneeName) {
        const members = await loadMembers();
        const named = members.map((member) => ({
          ...member,
          name: fold(member.user.fullName),
        }));
        const assigneeMatch = matchByName(named, args.assigneeName, (item) => item.name);
        if (assigneeMatch.status === 'resolved') {
          assignee = assigneeMatch.item;
        } else {
          unresolved.push('assignee');
        }
        options.assignees = members.map((member) => ({
          id: member.userId,
          name: member.user.fullName,
        }));
      }

      const due = resolveDueDate(args.dueDate, today);
      if (due && typeof due === 'object' && due.error) {
        return {
          status: 'rejected',
          message: `I could not read the date "${due.value}". Use a real date, or words like tomorrow, friday, or in 3 days.`,
        };
      }

      const priority = normalisePriority(args.priority);
      const body = {
        columnId: column?.id,
        title,
        ...(args.description ? { description: String(args.description).slice(0, 2000) } : {}),
        ...(priority ? { priority } : {}),
        ...(assignee ? { assigneeId: assignee.userId } : {}),
        ...(due ? { dueDate: due } : {}),
      };

      // A fully resolved proposal has to survive the same schema the board
      // form uses, so a card that could only fail on Apply is never shown.
      if (!unresolved.length) {
        const { proposalTaskFieldsSchema } = await import('../validation/task.validation.js');
        const fields = proposalTaskFieldsSchema.safeParse({
          title: body.title,
          description: body.description,
          priority: body.priority,
          dueDate: body.dueDate,
        });
        if (!fields.success) {
          return {
            status: 'rejected',
            message: 'The proposed task did not validate.',
            fields: fields.error.flatten().fieldErrors,
          };
        }
      }

      const action = {
        id: randomUUID(),
        kind: 'create_task',
        reason: args.reason ? trim(String(args.reason)) : null,
        unresolved,
        options,
        fields: {
          projectId: project?.id ?? null,
          projectName: project?.name ?? null,
          columnId: column?.id ?? null,
          columnName: column?.name ?? null,
          title: body.title,
          description: body.description ?? null,
          priority: body.priority ?? 'medium',
          assigneeId: assignee?.userId ?? null,
          assigneeName: assignee?.user.fullName ?? null,
          dueDate: body.dueDate ?? null,
        },
      };

      return {
        action,
        output: {
          status: unresolved.length ? 'needs_choices' : 'awaiting_confirmation',
          unresolved,
          message: unresolved.length
            ? `The card is showing, but the user must still choose: ${unresolved.join(', ')}.`
            : 'The card is showing. Tell the user to review and press Apply.',
        },
      };
    },

    async propose_move_task(args) {
      const wanted = fold(args.taskTitle);
      if (!wanted) return { status: 'rejected', message: 'A task title is required.' };

      const where = {
        project: { workspaceId, archivedAt: null },
        archivedAt: null,
        title: { contains: String(args.taskTitle).trim(), mode: 'insensitive' },
      };
      if (args.projectName) {
        const projects = await loadProjects();
        const match = matchByName(projects, args.projectName, (item) => fold(item.name));
        if (match.status !== 'resolved') return ambiguityOutput('projects', match.options ?? []);
        where.project.id = match.item.id;
      }

      const candidates = await prisma.task.findMany({
        where,
        select: {
          id: true,
          title: true,
          columnId: true,
          column: { select: { name: true } },
          project: { select: { id: true, name: true } },
        },
        take: 10,
      });

      if (!candidates.length) {
        return {
          status: 'rejected',
          message: `No task matching "${args.taskTitle}" is in this workspace.`,
        };
      }
      if (candidates.length > 1) {
        return ambiguityOutput('tasks', candidates);
      }

      const task = candidates[0];
      const columns = await loadColumns(task.project.id);
      const columnMatch = matchByName(columns, args.columnName, (item) => fold(item.name));
      const target = columnMatch.status === 'resolved' ? columnMatch.item : null;

      const action = {
        id: randomUUID(),
        kind: 'move_task',
        reason: args.reason ? trim(String(args.reason)) : null,
        unresolved: target ? [] : ['column'],
        options: { columns: columns.map((column) => ({ id: column.id, name: column.name })) },
        fields: {
          taskId: task.id,
          taskTitle: task.title,
          projectId: task.project.id,
          projectName: task.project.name,
          fromColumnName: task.column?.name ?? null,
          columnId: target?.id ?? null,
          columnName: target?.name ?? null,
        },
      };

      return {
        action,
        output: {
          status: target ? 'awaiting_confirmation' : 'needs_choices',
          message: target
            ? `"${task.title}" is on the card, waiting for the user to press Apply.`
            : `Which column should "${task.title}" move to? The card is offering: ${columns.map((column) => column.name).join(', ')}.`,
        },
      };
    },
  };

  async function execute(name, args) {
    const run = tools[name];
    if (!run) return { output: { status: 'unknown_tool', message: `No such tool: ${name}.` } };

    const result = await run(args ?? {});
    if (result?.action) {
      return { output: result.output, action: result.action };
    }
    return { output: result };
  }

  return { execute, maxRounds: MAX_TOOL_ROUNDS };
}

export const toolDefinitions = [
  {
    name: 'list_projects',
    description: 'List the projects in the current workspace with open, done and overdue counts.',
    parameters: { type: 'object', properties: {}, required: [] },
  },
  {
    name: 'list_members',
    description: 'List the people in the current workspace by name and role.',
    parameters: { type: 'object', properties: {}, required: [] },
  },
  {
    name: 'search_tasks',
    description:
      'Find tasks in the current workspace. Filter by project name, person name, status (open, done or all), a due-date window, or a word in the title. Dates are YYYY-MM-DD.',
    parameters: {
      type: 'object',
      properties: {
        projectName: { type: 'string', description: 'Project name as the user said it.' },
        assigneeName: { type: 'string', description: 'Person name as the user said it.' },
        status: { type: 'string', enum: ['open', 'done', 'all'], description: 'Defaults to all.' },
        dueAfter: { type: 'string', description: 'Earliest due date, YYYY-MM-DD.' },
        dueBefore: { type: 'string', description: 'Latest due date, YYYY-MM-DD.' },
        query: { type: 'string', description: 'Word or phrase in the task title.' },
        limit: { type: 'integer', description: 'Maximum rows, default 40.' },
      },
      required: [],
    },
  },
  {
    name: 'project_summary',
    description:
      'Numbers for one project: totals, open, completed, overdue, completion rate, breakdown by column and priority, and per-member load.',
    parameters: {
      type: 'object',
      properties: {
        projectName: { type: 'string', description: 'Project name as the user said it.' },
      },
      required: ['projectName'],
    },
  },
  {
    name: 'propose_create_task',
    description:
      'Offer a new task for the user to confirm. Never creates anything by itself. Say what you inferred in reason, and only fill fields the user actually gave you.',
    parameters: {
      type: 'object',
      properties: {
        projectName: { type: 'string', description: 'Which project it belongs in.' },
        title: { type: 'string', description: 'Imperative, under 200 characters.' },
        description: { type: 'string', description: 'Optional detail for the task body.' },
        columnName: {
          type: 'string',
          description: 'Board column; defaults to the first open one.',
        },
        assigneeName: { type: 'string', description: 'One person, by the name the user used.' },
        priority: {
          type: 'string',
          enum: ['low', 'medium', 'high', 'urgent'],
          description: 'Only if the user signalled it.',
        },
        dueDate: {
          type: 'string',
          description: 'YYYY-MM-DD, or words like tomorrow, friday, in 3 days.',
        },
        reason: { type: 'string', description: 'One line telling the user why you chose this.' },
      },
      required: ['projectName', 'title'],
    },
  },
  {
    name: 'propose_move_task',
    description: 'Offer to move an existing task to another board column, for the user to confirm.',
    parameters: {
      type: 'object',
      properties: {
        taskTitle: { type: 'string', description: 'Words from the task title.' },
        projectName: { type: 'string', description: 'Project, if the user named one.' },
        columnName: { type: 'string', description: 'Destination column.' },
        reason: { type: 'string', description: 'One line for the user.' },
      },
      required: ['taskTitle', 'columnName'],
    },
  },
];
