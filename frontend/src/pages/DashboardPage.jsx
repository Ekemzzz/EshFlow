import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { ActivityFeed } from '../components/ActivityFeed';
import { Alert } from '../components/Alert';
import { Button } from '../components/Button';
import { ProgressBar } from '../components/ProgressBar';
import { useAuth } from '../features/auth/use-auth';
import { roleLabels } from '../features/workspaces/permissions';
import { useWorkspaces } from '../features/workspaces/use-workspaces';
import * as workspaceService from '../features/workspaces/workspace-service';
import { dateKey, formatDate, isDueSoon, isOverdue } from '../lib/format-date';
import { priorityClasses, priorityLabels } from '../lib/task-meta';

const kindLabels = { task: 'Task', milestone: 'Milestone', project: 'Project' };
const kindClasses = {
  task: 'border-indigo-500/40 bg-indigo-500/10 text-indigo-300',
  milestone: 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300',
  project: 'border-sky-500/40 bg-sky-500/10 text-sky-300',
};
const projectBarColors = ['bg-indigo-500', 'bg-violet-500', 'bg-emerald-500', 'bg-amber-500'];
const projectBubbleColors = [
  'bg-indigo-500/15 text-indigo-300',
  'bg-violet-500/15 text-violet-300',
  'bg-emerald-500/15 text-emerald-300',
  'bg-amber-500/15 text-amber-300',
];
const donutColors = ['#6366f1', '#38bdf8', '#a78bfa', '#fbbf24', '#34d399'];
const axisTick = { fill: '#94a3b8', fontSize: 12 };
const gridStroke = '#1e293b';
const tooltipStyle = {
  backgroundColor: '#0f172a',
  border: '1px solid #334155',
  borderRadius: 12,
  color: '#e2e8f0',
};
const weekdays = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

function greeting() {
  const hour = new Date().getHours();
  if (hour < 12) return 'Good morning';
  if (hour < 18) return 'Good afternoon';
  return 'Good evening';
}

function shiftKey(key, days) {
  const date = new Date(`${key}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

function weekDays(today) {
  const date = new Date(`${today}T00:00:00Z`);
  const offset = (date.getUTCDay() + 6) % 7;
  const monday = shiftKey(today, -offset);
  return Array.from({ length: 7 }, (_, index) => shiftKey(monday, index));
}

function shortDate(key) {
  return new Date(`${key}T00:00:00Z`).toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
  });
}

function initials(name) {
  return name
    .split(' ')
    .map((part) => part[0])
    .slice(0, 2)
    .join('')
    .toUpperCase();
}

function Icon({ path, className }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      {path}
    </svg>
  );
}

const icons = {
  folder: <path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />,
  check: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="m8.5 12.5 2.5 2.5 4.5-5" />
    </>
  ),
  clock: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v5l3 2" />
    </>
  ),
  alert: (
    <>
      <path d="M12 3 2.5 20h19z" />
      <path d="M12 9v5" />
      <path d="M12 17.5v.5" />
    </>
  ),
  users: (
    <>
      <circle cx="9" cy="8" r="3.5" />
      <path d="M2.5 20c.5-3.5 3-5.5 6.5-5.5s6 2 6.5 5.5" />
      <path d="M16 5a3.5 3.5 0 0 1 0 7" />
      <path d="M18 14.5c2 .8 3.2 2.6 3.5 5.5" />
    </>
  ),
};

function Delta({ delta, caption }) {
  if (!delta) return null;
  const up = delta.percentChange > 0;
  const flat = delta.percentChange === 0;
  return (
    <p className="mt-2 text-xs text-slate-500">
      <span
        className={`font-semibold ${flat ? 'text-slate-400' : up ? 'text-emerald-300' : 'text-rose-400'}`}
      >
        {flat ? '→ 0%' : `${up ? '↑' : '↓'} ${Math.abs(delta.percentChange)}%`}
      </span>{' '}
      {caption}
    </p>
  );
}

function MetricCard({ icon, bubble, label, value, delta, caption, hint, tone, to }) {
  const valueClass =
    tone === 'danger' && value > 0
      ? 'text-rose-400'
      : tone === 'success'
        ? 'text-emerald-300'
        : 'text-slate-100';
  const body = (
    <>
      <div className="flex items-center gap-3">
        <span
          className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full ${bubble}`}
        >
          <Icon path={icons[icon]} className="h-5 w-5" />
        </span>
        <p className="min-w-0 text-sm text-slate-500">{label}</p>
      </div>
      <p className={`mt-3 text-2xl font-bold sm:text-3xl ${valueClass}`}>{value}</p>
      {delta ? <Delta delta={delta} caption={caption} /> : null}
      {hint ? <p className="mt-2 text-xs text-slate-500">{hint}</p> : null}
    </>
  );
  const className =
    'rounded-2xl border border-slate-800 bg-slate-900 p-4 transition hover:border-slate-600 sm:p-5';
  return to ? (
    <Link to={to} className={`block ${className}`}>
      {body}
    </Link>
  ) : (
    <section className={className}>{body}</section>
  );
}

function DeadlineRow({ item, today }) {
  const overdue = isOverdue(item.dueDate, today);
  const dueSoon = isDueSoon(item.dueDate, 3, today);
  return (
    <li className="flex items-start gap-3 text-sm">
      <span
        className={`mt-0.5 shrink-0 rounded-full border px-2 py-0.5 text-xs font-semibold ${kindClasses[item.kind]}`}
      >
        {kindLabels[item.kind]}
      </span>
      <div className="min-w-0">
        <Link
          to={`/projects/${item.projectId}`}
          className="block truncate font-semibold text-slate-200 hover:text-indigo-300"
        >
          {item.title}
        </Link>
        <p className="text-xs text-slate-500">
          {item.projectName}
          {item.assigneeName ? ` · ${item.assigneeName}` : ''}
        </p>
      </div>
      <span
        className={`ml-auto shrink-0 text-xs font-semibold ${
          overdue ? 'text-rose-400' : dueSoon ? 'text-amber-300' : 'text-slate-400'
        }`}
      >
        {formatDate(item.dueDate)}
        {overdue && ' · Overdue'}
      </span>
    </li>
  );
}

function WeekStrip({ workspaceId, today }) {
  const days = useMemo(() => weekDays(today), [today]);
  const [selectedDay, setSelectedDay] = useState(today);
  const weekQuery = useQuery({
    queryKey: ['calendar', workspaceId, days[0], days[6], '', '', false],
    queryFn: () => workspaceService.getCalendar(workspaceId, { from: days[0], to: days[6] }),
  });
  const items = useMemo(() => {
    const data = weekQuery.data;
    if (!data) return [];
    const normalize = (kind, raw, projectName, done) => ({
      kind,
      id: raw.id,
      title: raw.title ?? raw.name,
      projectName,
      date: dateKey(raw.dueDate),
      done,
      overdue: !done && dateKey(raw.dueDate) < today,
    });
    return [
      ...data.tasks.map((task) => normalize('task', task, task.projectName, task.isDone)),
      ...data.milestones.map((milestone) =>
        normalize('milestone', milestone, milestone.projectName, Boolean(milestone.completedAt)),
      ),
      ...data.projects.map((project) => normalize('project', project, project.name, false)),
    ].sort((a, b) => a.date.localeCompare(b.date));
  }, [weekQuery.data, today]);
  const dayItems = items.filter((item) => item.date === selectedDay);

  function dotClass(item) {
    if (item.overdue) return 'bg-rose-400';
    if (item.kind === 'milestone') return 'bg-emerald-400';
    if (item.kind === 'project') return 'bg-sky-400';
    return 'bg-indigo-400';
  }

  return (
    <section className="rounded-2xl border border-slate-800 bg-slate-900 p-6">
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-lg font-semibold">This week</h2>
        <Link to="/calendar" className="text-sm font-semibold text-indigo-400 hover:underline">
          Calendar →
        </Link>
      </div>
      <div className="mt-4 grid grid-cols-7 gap-1">
        {days.map((day, index) => {
          const count = items.filter((item) => item.date === day).length;
          const selected = day === selectedDay;
          return (
            <button
              key={day}
              type="button"
              onClick={() => setSelectedDay(day)}
              className={`flex flex-col items-center gap-1 rounded-xl px-1 py-2 text-xs transition ${
                selected
                  ? 'bg-indigo-500/20 text-indigo-200'
                  : 'text-slate-400 hover:bg-slate-800/60'
              } ${day === today ? 'ring-1 ring-indigo-400' : ''}`}
              aria-pressed={selected}
            >
              <span className="text-[10px] uppercase text-slate-500">{weekdays[index]}</span>
              <span className="font-semibold">{Number(day.slice(8))}</span>
              <span className="flex h-1.5 gap-0.5">
                {items
                  .filter((item) => item.date === day)
                  .slice(0, 3)
                  .map((item) => (
                    <span
                      key={`${item.kind}-${item.id}`}
                      className={`h-1.5 w-1.5 rounded-full ${dotClass(item)}`}
                    />
                  ))}
                {count === 0 && <span className="h-1.5 w-1.5 rounded-full bg-slate-800" />}
              </span>
            </button>
          );
        })}
      </div>
      <p className="mt-4 text-xs font-semibold uppercase tracking-wide text-slate-500">
        {shortDate(selectedDay)}
      </p>
      {weekQuery.isPending ? (
        <p className="mt-2 text-sm text-slate-500" role="status">
          Loading week…
        </p>
      ) : dayItems.length === 0 ? (
        <p className="mt-2 text-sm text-slate-500">Nothing due on this day.</p>
      ) : (
        <ul className="mt-2 space-y-2">
          {dayItems.slice(0, 4).map((item) => (
            <li key={`${item.kind}-${item.id}`} className="flex items-center gap-2 text-sm">
              <span className={`h-2 w-2 shrink-0 rounded-full ${dotClass(item)}`} />
              <span
                className={`min-w-0 flex-1 truncate font-semibold ${
                  item.done ? 'text-slate-500 line-through' : 'text-slate-200'
                }`}
              >
                {item.title}
              </span>
              <span className="ml-auto max-w-28 shrink-0 truncate text-right text-xs text-slate-500">
                {item.projectName}
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function TasksDonut({ tasksByColumn }) {
  const total = tasksByColumn.reduce((sum, column) => sum + column.count, 0);
  const segments = tasksByColumn.filter((column) => column.count > 0);
  return (
    <section className="min-w-0 rounded-2xl border border-slate-800 bg-slate-900 p-6">
      <h2 className="text-lg font-semibold">Tasks overview</h2>
      {total === 0 ? (
        <p className="mt-3 text-sm text-slate-500">
          No tasks yet — the overview fills in as you add work.
        </p>
      ) : (
        <>
          <div
            className="relative mt-2 h-52 overflow-x-clip"
            role="img"
            aria-label={segments.map((s) => `${s.count} ${s.name}`).join(', ')}
          >
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={segments}
                  dataKey="count"
                  nameKey="name"
                  innerRadius="68%"
                  outerRadius="92%"
                  paddingAngle={2}
                  strokeWidth={0}
                >
                  {segments.map((segment, index) => (
                    <Cell
                      key={segment.name}
                      fill={segment.isDone ? '#34d399' : donutColors[index % donutColors.length]}
                    />
                  ))}
                </Pie>
                <Tooltip contentStyle={tooltipStyle} formatter={(value, name) => [value, name]} />
              </PieChart>
            </ResponsiveContainer>
            <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
              <p className="text-3xl font-bold text-slate-100">{total}</p>
              <p className="text-xs text-slate-500">Total tasks</p>
            </div>
          </div>
          <ul className="mt-3 space-y-2">
            {tasksByColumn.map((column, index) => (
              <li key={column.name} className="flex items-center gap-2 text-sm">
                <span
                  className="h-2.5 w-2.5 rounded-full"
                  style={{
                    backgroundColor: column.isDone
                      ? '#34d399'
                      : donutColors[index % donutColors.length],
                  }}
                />
                <span className="text-slate-400">{column.name}</span>
                <span className="ml-auto font-semibold text-slate-200">{column.count}</span>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}

function TrendChart({ activityTrend }) {
  const totals = activityTrend.reduce(
    (sum, day) => ({
      created: sum.created + day.created,
      completed: sum.completed + day.completed,
    }),
    { created: 0, completed: 0 },
  );
  const data = activityTrend.map((day) => ({ ...day, label: shortDate(day.date) }));
  return (
    <section className="min-w-0 rounded-2xl border border-slate-800 bg-slate-900 p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-lg font-semibold">Tasks activity</h2>
        <div className="flex items-center gap-4 text-xs text-slate-400">
          <span className="flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-indigo-500" /> Completed
          </span>
          <span className="flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-sky-400" /> Created
          </span>
        </div>
      </div>
      <p className="mt-2 text-sm text-slate-400">
        Last 7 days: {totals.completed} completed, {totals.created} created.
      </p>
      {totals.created === 0 && totals.completed === 0 ? (
        <p className="mt-6 rounded-xl border border-dashed border-slate-700 p-6 text-center text-sm text-slate-500">
          No task movement in the last 7 days.
        </p>
      ) : (
        <div
          className="mt-4 h-56 overflow-x-clip"
          role="img"
          aria-label={`Daily created and completed tasks: ${data.map((d) => `${d.label} ${d.created} created ${d.completed} completed`).join('; ')}`}
        >
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={data} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
              <CartesianGrid stroke={gridStroke} vertical={false} />
              <XAxis dataKey="label" tick={axisTick} stroke={gridStroke} />
              <YAxis tick={axisTick} allowDecimals={false} stroke={gridStroke} />
              <Tooltip contentStyle={tooltipStyle} />
              <Bar
                dataKey="completed"
                name="Completed"
                stackId="day"
                fill="#6366f1"
                radius={[0, 0, 0, 0]}
              />
              <Bar
                dataKey="created"
                name="Created"
                stackId="day"
                fill="#38bdf8"
                radius={[6, 6, 0, 0]}
              />
            </BarChart>
          </ResponsiveContainer>
        </div>
      )}
    </section>
  );
}

function TeamPanel({ team }) {
  return (
    <section className="rounded-2xl border border-slate-800 bg-slate-900 p-6">
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-lg font-semibold">Team members</h2>
        <Link to="/team" className="text-sm font-semibold text-indigo-400 hover:underline">
          View all →
        </Link>
      </div>
      {team.length === 0 ? (
        <p className="mt-3 text-sm text-slate-500">No members yet.</p>
      ) : (
        <ul className="mt-4 divide-y divide-slate-800/60">
          {team.slice(0, 6).map((member) => (
            <li key={member.userId} className="flex items-center gap-3 py-3">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-indigo-500/15 text-xs font-bold text-indigo-300">
                {initials(member.fullName)}
              </span>
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold text-slate-200">{member.fullName}</p>
                <p className="text-xs text-slate-500">{roleLabels[member.role]}</p>
              </div>
              <span className="ml-auto flex shrink-0 items-center gap-2 text-xs text-slate-400">
                {member.overdueTasks > 0 && (
                  <span
                    className="h-2 w-2 rounded-full bg-rose-400"
                    title={`${member.overdueTasks} overdue`}
                  />
                )}
                {member.openTasks} open
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function KanbanPreview({ preview, today }) {
  return (
    <section className="rounded-2xl border border-slate-800 bg-slate-900 p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-lg font-semibold">
          Kanban board <span className="text-slate-500">· {preview.project.name}</span>
        </h2>
        <Link
          to={`/projects/${preview.project.id}`}
          className="text-sm font-semibold text-indigo-400 hover:underline"
        >
          View full board →
        </Link>
      </div>
      <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {preview.columns.map((column) => (
          <div key={column.id} className="rounded-xl border border-slate-800 bg-slate-950/60 p-3">
            <div className="flex items-center justify-between px-1">
              <p
                className={`text-sm font-semibold ${column.isDone ? 'text-emerald-300' : 'text-slate-200'}`}
              >
                {column.name}
              </p>
              <span className="rounded-full bg-slate-800 px-2 py-0.5 text-xs font-semibold text-slate-400">
                {column.count}
              </span>
            </div>
            <ul className="mt-3 space-y-2">
              {column.tasks.length === 0 && (
                <li className="rounded-lg border border-dashed border-slate-800 p-3 text-center text-xs text-slate-600">
                  Empty
                </li>
              )}
              {column.tasks.map((task) => {
                const overdue = isOverdue(task.dueDate, today);
                return (
                  <li key={task.id} className="rounded-lg border border-slate-800 bg-slate-900 p-3">
                    <p className="truncate text-sm font-semibold text-slate-200">{task.title}</p>
                    <div className="mt-2 flex items-center gap-2">
                      <span
                        className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${priorityClasses[task.priority]}`}
                      >
                        {priorityLabels[task.priority]}
                      </span>
                      {task.dueDate && (
                        <span
                          className={`text-[10px] font-semibold ${overdue ? 'text-rose-400' : 'text-slate-500'}`}
                        >
                          {formatDate(task.dueDate)}
                        </span>
                      )}
                      {task.assigneeName && (
                        <span
                          className="ml-auto flex h-5 w-5 items-center justify-center rounded-full bg-slate-800 text-[9px] font-bold text-slate-300"
                          title={task.assigneeName}
                        >
                          {initials(task.assigneeName)}
                        </span>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
            <Link
              to={`/projects/${preview.project.id}`}
              className="mt-3 block rounded-lg border border-dashed border-slate-700 py-2 text-center text-xs font-semibold text-slate-400 hover:border-indigo-400 hover:text-indigo-300"
            >
              + Add task
            </Link>
          </div>
        ))}
      </div>
    </section>
  );
}

export default function DashboardPage() {
  const { user } = useAuth();
  const { selectedWorkspace } = useWorkspaces();
  const workspaceId = selectedWorkspace.id;
  const firstName = user.fullName.split(' ')[0];

  const dashboardQuery = useQuery({
    queryKey: ['dashboard', workspaceId],
    queryFn: () => workspaceService.getDashboard(workspaceId),
  });

  const data = dashboardQuery.data;
  const today = data?.today;

  return (
    <main className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="break-words text-sm font-semibold uppercase tracking-[0.2em] text-indigo-400">
            {selectedWorkspace.name}
          </p>
          <h1 className="mt-3 break-words text-2xl font-bold tracking-tight sm:text-4xl">
            {greeting()}, {firstName}
          </h1>
          <p className="mt-3 max-w-2xl leading-7 text-slate-400">
            Here is what is happening across your projects today.
          </p>
        </div>
        {today && (
          <p className="rounded-xl border border-slate-800 bg-slate-900 px-4 py-2 text-sm text-slate-400">
            {shortDate(today)} · {user.timezone}
          </p>
        )}
      </div>

      {dashboardQuery.isPending && (
        <p className="mt-8 text-sm text-slate-500" role="status">
          Loading your dashboard…
        </p>
      )}
      {dashboardQuery.error && (
        <div className="mt-8 space-y-4">
          <Alert>{dashboardQuery.error.message}</Alert>
          <Button type="button" onClick={() => dashboardQuery.refetch()}>
            Retry
          </Button>
        </div>
      )}

      {data && (
        <>
          <div className="mt-8 grid grid-cols-2 gap-3 sm:gap-4 sm:grid-cols-3 lg:grid-cols-5">
            <MetricCard
              icon="folder"
              bubble="bg-indigo-500/15 text-indigo-300"
              label="Active projects"
              value={data.metrics.totalProjects}
              delta={data.deltas.projects}
              caption="vs 30 days ago"
              to="/projects"
            />
            <MetricCard
              icon="check"
              bubble="bg-emerald-500/15 text-emerald-300"
              label="Completed this month"
              value={data.deltas.completed.current}
              delta={data.deltas.completed}
              caption="vs last month"
              tone="success"
            />
            <MetricCard
              icon="clock"
              bubble="bg-amber-500/15 text-amber-300"
              label="Open tasks"
              value={data.metrics.activeTasks}
              delta={data.deltas.open}
              caption="vs 30 days ago"
            />
            <MetricCard
              icon="alert"
              bubble="bg-rose-500/15 text-rose-300"
              label="Overdue"
              value={data.metrics.overdueTasks}
              hint={data.metrics.overdueTasks > 0 ? 'Needs attention' : 'All clear'}
              tone="danger"
              to="/calendar"
            />
            <MetricCard
              icon="users"
              bubble="bg-violet-500/15 text-violet-300"
              label="Team members"
              value={data.deltas.members.current}
              hint={`${data.deltas.members.activeThisMonth} active this month`}
              to="/team"
            />
          </div>

          <div className="mt-6 grid gap-6 md:grid-cols-2 lg:grid-cols-3">
            <section className="rounded-2xl border border-slate-800 bg-slate-900 p-6">
              <div className="flex items-center justify-between gap-3">
                <h2 className="text-lg font-semibold">Project progress</h2>
                <Link
                  to="/projects"
                  className="text-sm font-semibold text-indigo-400 hover:underline"
                >
                  View all →
                </Link>
              </div>
              {data.projects.length === 0 ? (
                <p className="mt-3 text-sm text-slate-500">
                  No active projects yet. Create one to start tracking progress.
                </p>
              ) : (
                <ul className="mt-4 space-y-4">
                  {data.projects.slice(0, 5).map((project, index) => (
                    <li key={project.id}>
                      <Link to={`/projects/${project.id}`} className="group block">
                        <div className="flex items-center gap-3">
                          <span
                            className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${projectBubbleColors[index % projectBubbleColors.length]}`}
                          >
                            <Icon path={icons.folder} className="h-4 w-4" />
                          </span>
                          <p className="truncate text-sm font-semibold text-slate-200 group-hover:text-indigo-300">
                            {project.name}
                          </p>
                          <span className="ml-auto text-sm font-bold text-slate-100">
                            {project.progressPercent}%
                          </span>
                        </div>
                        <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-slate-800">
                          <div
                            className={`h-full rounded-full ${projectBarColors[index % projectBarColors.length]}`}
                            style={{ width: `${project.progressPercent}%` }}
                          />
                        </div>
                        <p className="mt-1 text-xs text-slate-500">
                          {project.doneTasks} of {project.totalTasks} tasks done
                          {project.dueDate ? ` · due ${formatDate(project.dueDate)}` : ''}
                        </p>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <TasksDonut tasksByColumn={data.tasksByColumn} />
            <WeekStrip workspaceId={workspaceId} today={today} />
          </div>

          <div className="mt-6 grid gap-6 lg:grid-cols-2">
            <TeamPanel team={data.team} />
            <TrendChart activityTrend={data.activityTrend} />
          </div>

          {data.boardPreview && (
            <div className="mt-6">
              <KanbanPreview preview={data.boardPreview} today={today} />
            </div>
          )}

          <div className="mt-6 grid gap-6 md:grid-cols-2 lg:grid-cols-3">
            <section className="rounded-2xl border border-slate-800 bg-slate-900 p-6">
              <div className="flex items-center justify-between gap-3">
                <h2 className="text-lg font-semibold">Upcoming deadlines</h2>
                <Link
                  to="/calendar"
                  className="text-sm font-semibold text-indigo-400 hover:underline"
                >
                  Calendar →
                </Link>
              </div>
              {data.upcomingDeadlines.length === 0 ? (
                <p className="mt-3 text-sm text-slate-500">Nothing due in the next 7 days.</p>
              ) : (
                <ul className="mt-4 space-y-3">
                  {data.upcomingDeadlines.map((item) => (
                    <DeadlineRow key={`${item.kind}-${item.id}`} item={item} today={today} />
                  ))}
                </ul>
              )}
            </section>

            <section className="rounded-2xl border border-slate-800 bg-slate-900 p-6">
              <h2 className="text-lg font-semibold">
                My tasks <span className="text-slate-500">· {data.metrics.myOpenTasks}</span>
              </h2>
              {data.myTasks.length === 0 ? (
                <p className="mt-3 text-sm text-slate-500">
                  Nothing is assigned to you right now. Enjoy the calm.
                </p>
              ) : (
                <ul className="mt-4 divide-y divide-slate-800">
                  {data.myTasks.slice(0, 6).map((task) => {
                    const overdue = isOverdue(task.dueDate, today);
                    const dueSoon = isDueSoon(task.dueDate, 3, today);
                    return (
                      <li key={task.id} className="py-3 text-sm">
                        <div className="flex items-center gap-2">
                          <span
                            className={`shrink-0 rounded-full border px-2 py-0.5 text-xs font-semibold ${priorityClasses[task.priority]}`}
                          >
                            {priorityLabels[task.priority]}
                          </span>
                          <Link
                            to={`/projects/${task.projectId}`}
                            className="truncate font-semibold text-slate-200 hover:text-indigo-300"
                          >
                            {task.title}
                          </Link>
                        </div>
                        <p className="mt-1 text-xs text-slate-500">
                          {task.projectName} · {task.columnName}
                          <span
                            className={`ml-2 font-semibold ${overdue ? 'text-rose-400' : dueSoon ? 'text-amber-300' : 'text-slate-400'}`}
                          >
                            {task.dueDate
                              ? `${formatDate(task.dueDate)}${overdue ? ' · Overdue' : ''}`
                              : 'No due date'}
                          </span>
                        </p>
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>

            <section className="rounded-2xl border border-slate-800 bg-slate-900 p-6">
              <h2 className="text-lg font-semibold">Recent activity</h2>
              <ActivityFeed entries={data.recentActivity} />
            </section>
          </div>
        </>
      )}
    </main>
  );
}
