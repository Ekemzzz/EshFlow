import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Alert } from '../components/Alert';
import { Button } from '../components/Button';
import { ProgressBar } from '../components/ProgressBar';
import { useAuth } from '../features/auth/use-auth';
import { useWorkspaces } from '../features/workspaces/use-workspaces';
import * as projectService from '../features/projects/project-service';
import * as workspaceService from '../features/workspaces/workspace-service';
import { formatDate, isOverdue, todayString } from '../lib/format-date';
import { priorityLabels } from '../lib/task-meta';

const inputClass =
  'rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-200 focus:border-indigo-400 focus:outline-none';
const axisTick = { fill: '#94a3b8', fontSize: 12 };
const gridStroke = '#1e293b';
const tooltipStyle = {
  backgroundColor: '#0f172a',
  border: '1px solid #334155',
  borderRadius: 12,
  color: '#e2e8f0',
};
const priorityColors = {
  urgent: '#fb7185',
  high: '#fbbf24',
  medium: '#38bdf8',
  low: '#94a3b8',
};

function shiftDate(key, days) {
  const date = new Date(`${key}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

function shortDate(key) {
  return new Date(`${key}T00:00:00Z`).toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
  });
}

function SummaryCard({ label, value, hint, tone = 'default' }) {
  const valueClass =
    tone === 'danger' && value > 0
      ? 'text-rose-400'
      : tone === 'success'
        ? 'text-emerald-300'
        : 'text-slate-100';
  return (
    <section className="rounded-2xl border border-slate-800 bg-slate-900 p-4 sm:p-5">
      <p className="min-w-0 text-sm text-slate-500">{label}</p>
      <p className={`mt-2 text-2xl font-bold sm:text-3xl ${valueClass}`}>{value}</p>
      {hint && <p className="mt-1 text-xs text-slate-500">{hint}</p>}
    </section>
  );
}

// Every chart ships with a visible plain-language summary so the numbers
// stay readable without relying on the graphic alone.
function ChartCard({ title, summary, empty, children }) {
  return (
    <section className="min-w-0 rounded-2xl border border-slate-800 bg-slate-900 p-6">
      <h2 className="text-lg font-semibold">{title}</h2>
      <p className="mt-2 text-sm leading-6 text-slate-400">{summary}</p>
      {empty ? (
        <p className="mt-6 rounded-xl border border-dashed border-slate-700 p-6 text-center text-sm text-slate-500">
          {empty}
        </p>
      ) : (
        <div className="mt-4 h-64 overflow-x-clip" role="img" aria-label={summary}>
          <ResponsiveContainer width="100%" height="100%">
            {children}
          </ResponsiveContainer>
        </div>
      )}
    </section>
  );
}

export default function ReportsPage() {
  const { user } = useAuth();
  const { selectedWorkspace } = useWorkspaces();
  const workspaceId = selectedWorkspace.id;
  const initialToday = todayString(user.timezone);
  const [projectId, setProjectId] = useState('');
  const [from, setFrom] = useState(shiftDate(initialToday, -29));
  const [to, setTo] = useState(initialToday);

  const rangeValid = Boolean(from && to && from <= to);
  const reportsQuery = useQuery({
    queryKey: ['reports', workspaceId, from, to, projectId],
    queryFn: () =>
      workspaceService.getReports(workspaceId, {
        from,
        to,
        projectId: projectId || undefined,
      }),
    enabled: rangeValid,
  });
  const projectsQuery = useQuery({
    queryKey: ['projects-list', workspaceId],
    queryFn: () => projectService.listProjects(workspaceId),
  });

  const data = reportsQuery.data;
  const today = data?.today ?? initialToday;
  const priorityData = data
    ? Object.entries(data.byPriority).map(([priority, count]) => ({
        priority,
        label: priorityLabels[priority],
        count,
      }))
    : [];
  const memberData = data
    ? data.members.map((member) => ({ ...member, firstName: member.fullName.split(' ')[0] }))
    : [];
  const busiestDay = data
    ? data.completedOverTime.reduce(
        (best, bucket) => (bucket.count > (best?.count ?? 0) ? bucket : best),
        null,
      )
    : null;
  const topMember = memberData.find((member) => member.completedInRange > 0);

  function applyQuickRange(days) {
    const currentToday = todayString(user.timezone);
    setTo(currentToday);
    setFrom(shiftDate(currentToday, -(days - 1)));
  }

  return (
    <main className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
      <p className="break-words text-sm font-semibold uppercase tracking-[0.2em] text-indigo-400">
        {selectedWorkspace.name}
      </p>
      <h1 className="mt-3 text-3xl font-bold tracking-tight sm:text-4xl">Reports</h1>
      <p className="mt-3 max-w-2xl leading-7 text-slate-400">
        Answer the everyday questions: how much is done, what is stuck, who is carrying the
        workload, and which projects need attention.
      </p>

      <div className="mt-6 flex flex-wrap items-end gap-3">
        <label className="flex flex-col gap-1 text-xs font-semibold text-slate-400">
          Project
          <select
            className={inputClass}
            value={projectId}
            onChange={(event) => setProjectId(event.target.value)}
          >
            <option value="">All projects</option>
            {(projectsQuery.data?.projects ?? []).map((project) => (
              <option key={project.id} value={project.id}>
                {project.name}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-xs font-semibold text-slate-400">
          From
          <input
            type="date"
            className={inputClass}
            value={from}
            onChange={(event) => setFrom(event.target.value)}
          />
        </label>
        <label className="flex flex-col gap-1 text-xs font-semibold text-slate-400">
          To
          <input
            type="date"
            className={inputClass}
            value={to}
            onChange={(event) => setTo(event.target.value)}
          />
        </label>
        <div className="flex gap-2">
          {[7, 30, 90].map((days) => (
            <Button
              key={days}
              type="button"
              className="bg-slate-800 px-3 py-2 text-sm text-slate-200 hover:bg-slate-700"
              onClick={() => applyQuickRange(days)}
            >
              {days} days
            </Button>
          ))}
        </div>
      </div>
      {!rangeValid && (
        <p className="mt-3 text-sm text-amber-300" role="alert">
          The start date must be on or before the end date.
        </p>
      )}

      {reportsQuery.isPending && rangeValid && (
        <p className="mt-8 text-sm text-slate-500" role="status">
          Crunching the numbers…
        </p>
      )}
      {reportsQuery.error && (
        <div className="mt-8 space-y-4">
          <Alert>{reportsQuery.error.message}</Alert>
          <Button type="button" onClick={() => reportsQuery.refetch()}>
            Retry
          </Button>
        </div>
      )}

      {data && (
        <>
          <div className="mt-8 grid grid-cols-2 gap-3 sm:gap-4 sm:grid-cols-3 lg:grid-cols-5">
            <SummaryCard
              label="Total tasks"
              value={data.summary.totalTasks}
              hint="Archived excluded"
            />
            <SummaryCard label="Open" value={data.summary.openTasks} />
            <SummaryCard
              label="Completed"
              value={data.summary.completedTasks}
              hint={`${data.summary.completionRate}% completion rate`}
              tone="success"
            />
            <SummaryCard
              label="Overdue"
              value={data.summary.overdueTasks}
              hint={`As of ${shortDate(today)} in your time zone`}
              tone="danger"
            />
            <SummaryCard
              label="Completed in range"
              value={data.summary.completedInRange}
              hint={`${shortDate(data.range.from)} – ${shortDate(data.range.to)}`}
            />
          </div>

          {data.summary.totalTasks === 0 ? (
            <section className="mt-8 rounded-2xl border border-dashed border-slate-700 p-10 text-center">
              <h2 className="text-lg font-semibold">Nothing to report yet</h2>
              <p className="mx-auto mt-2 max-w-md text-sm leading-6 text-slate-500">
                {projectId
                  ? 'This project has no tasks yet. Add a few and the reports will fill in automatically.'
                  : 'Create a project and add tasks — completion rates, workload, and trends appear here as soon as there is data.'}
              </p>
              <Link
                to="/projects"
                className="mt-4 inline-block text-sm font-semibold text-indigo-400 hover:underline"
              >
                Go to projects →
              </Link>
            </section>
          ) : (
            <>
              <div className="mt-8 grid gap-6 lg:grid-cols-2">
                <ChartCard
                  title="Completed tasks over time"
                  summary={
                    data.summary.completedInRange === 0
                      ? `No tasks were completed between ${shortDate(data.range.from)} and ${shortDate(data.range.to)}.`
                      : `${data.summary.completedInRange} ${data.summary.completedInRange === 1 ? 'task was' : 'tasks were'} completed between ${shortDate(data.range.from)} and ${shortDate(data.range.to)}${busiestDay && busiestDay.count > 0 ? `; the busiest day was ${shortDate(busiestDay.date)} with ${busiestDay.count}` : ''}.`
                  }
                  empty={
                    data.summary.completedInRange === 0
                      ? 'Move tasks into a Done column to start the trend line.'
                      : undefined
                  }
                >
                  <AreaChart
                    data={data.completedOverTime}
                    margin={{ top: 8, right: 8, left: -16, bottom: 0 }}
                  >
                    <CartesianGrid stroke={gridStroke} vertical={false} />
                    <XAxis
                      dataKey="date"
                      tick={axisTick}
                      tickFormatter={shortDate}
                      minTickGap={28}
                      stroke={gridStroke}
                    />
                    <YAxis tick={axisTick} allowDecimals={false} stroke={gridStroke} />
                    <Tooltip
                      contentStyle={tooltipStyle}
                      labelFormatter={(value) => shortDate(value)}
                      formatter={(value) => [value, 'Completed']}
                    />
                    <Area
                      type="monotone"
                      dataKey="count"
                      stroke="#6366f1"
                      strokeWidth={2}
                      fill="#6366f1"
                      fillOpacity={0.18}
                    />
                  </AreaChart>
                </ChartCard>

                <ChartCard
                  title="Tasks by workflow column"
                  summary={
                    data.byColumn.map((column) => `${column.count} in ${column.name}`).join(', ') +
                    '.'
                  }
                  empty={data.byColumn.length === 0 ? 'No columns to show.' : undefined}
                >
                  <BarChart
                    data={data.byColumn}
                    margin={{ top: 8, right: 8, left: -16, bottom: 0 }}
                  >
                    <CartesianGrid stroke={gridStroke} vertical={false} />
                    <XAxis dataKey="name" tick={axisTick} stroke={gridStroke} />
                    <YAxis tick={axisTick} allowDecimals={false} stroke={gridStroke} />
                    <Tooltip contentStyle={tooltipStyle} formatter={(value) => [value, 'Tasks']} />
                    <Bar dataKey="count" radius={[6, 6, 0, 0]}>
                      {data.byColumn.map((column) => (
                        <Cell key={column.name} fill={column.isDone ? '#34d399' : '#6366f1'} />
                      ))}
                    </Bar>
                  </BarChart>
                </ChartCard>

                <ChartCard
                  title="Open tasks by priority"
                  summary={
                    data.summary.openTasks === 0
                      ? 'There are no open tasks right now.'
                      : priorityData
                          .filter((entry) => entry.count > 0)
                          .map((entry) => `${entry.count} ${entry.label.toLowerCase()}`)
                          .join(', ') + '.'
                  }
                  empty={
                    data.summary.openTasks === 0 ? 'Everything is done. Nice work.' : undefined
                  }
                >
                  <BarChart data={priorityData} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
                    <CartesianGrid stroke={gridStroke} vertical={false} />
                    <XAxis dataKey="label" tick={axisTick} stroke={gridStroke} />
                    <YAxis tick={axisTick} allowDecimals={false} stroke={gridStroke} />
                    <Tooltip
                      contentStyle={tooltipStyle}
                      formatter={(value) => [value, 'Open tasks']}
                    />
                    <Bar dataKey="count" radius={[6, 6, 0, 0]}>
                      {priorityData.map((entry) => (
                        <Cell key={entry.priority} fill={priorityColors[entry.priority]} />
                      ))}
                    </Bar>
                  </BarChart>
                </ChartCard>

                <ChartCard
                  title="Member workload and completions"
                  summary={
                    topMember
                      ? `${topMember.fullName} completed the most in this range (${topMember.completedInRange}). ${data.summary.unassignedOpenTasks} open ${data.summary.unassignedOpenTasks === 1 ? 'task is' : 'tasks are'} unassigned.`
                      : `Nobody completed tasks in this range. ${data.summary.unassignedOpenTasks} open ${data.summary.unassignedOpenTasks === 1 ? 'task is' : 'tasks are'} unassigned.`
                  }
                  empty={memberData.length === 0 ? 'No members to show.' : undefined}
                >
                  <BarChart data={memberData} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
                    <CartesianGrid stroke={gridStroke} vertical={false} />
                    <XAxis dataKey="firstName" tick={axisTick} stroke={gridStroke} />
                    <YAxis tick={axisTick} allowDecimals={false} stroke={gridStroke} />
                    <Tooltip contentStyle={tooltipStyle} />
                    <Bar
                      dataKey="completedInRange"
                      name="Completed in range"
                      fill="#34d399"
                      radius={[6, 6, 0, 0]}
                    />
                    <Bar
                      dataKey="openTasks"
                      name="Currently open"
                      fill="#6366f1"
                      radius={[6, 6, 0, 0]}
                    />
                  </BarChart>
                </ChartCard>
              </div>

              <section className="mt-8 rounded-2xl border border-slate-800 bg-slate-900 p-6">
                <h2 className="text-lg font-semibold">Project performance</h2>
                <p className="mt-2 text-sm leading-6 text-slate-400">
                  {data.projects.length === 0
                    ? 'No active projects in this scope.'
                    : `${data.projects.length} active ${data.projects.length === 1 ? 'project' : 'projects'}; completion rate is done tasks divided by all non-archived tasks.`}
                </p>
                {data.projects.length > 0 && (
                  <ul className="mt-4 grid gap-4 sm:grid-cols-2">
                    {data.projects.map((project) => {
                      const overdue = isOverdue(project.dueDate, today);
                      return (
                        <li
                          key={project.id}
                          className="rounded-xl border border-slate-800 bg-slate-950/60 p-4"
                        >
                          <div className="flex items-center justify-between gap-3">
                            <Link
                              to={`/projects/${project.id}`}
                              className="truncate font-semibold text-slate-200 hover:text-indigo-300"
                            >
                              {project.name}
                            </Link>
                            <span className="shrink-0 text-sm font-bold text-slate-100">
                              {project.completionRate}%
                            </span>
                          </div>
                          <div className="mt-3">
                            <ProgressBar percent={project.completionRate} />
                          </div>
                          <p className="mt-2 text-xs text-slate-500">
                            {project.doneTasks} done · {project.openTasks} open ·{' '}
                            {project.totalTasks} total
                          </p>
                          <p className="mt-1 text-xs font-semibold">
                            {project.overdueTasks > 0 ? (
                              <span className="text-rose-400">
                                {project.overdueTasks} overdue{' '}
                                {project.overdueTasks === 1 ? 'task' : 'tasks'}
                              </span>
                            ) : (
                              <span className="text-emerald-300">No overdue tasks</span>
                            )}
                            <span className="text-slate-500">
                              {' '}
                              ·{' '}
                              {project.dueDate
                                ? `Due ${formatDate(project.dueDate)}${overdue ? ' (overdue)' : ''}`
                                : 'No deadline'}
                            </span>
                          </p>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </section>

              <section className="mt-8 rounded-2xl border border-slate-800 bg-slate-900 p-6">
                <h2 className="text-lg font-semibold">Per-member detail</h2>
                <p className="mt-2 text-sm text-slate-400">
                  The same numbers as the chart above, in table form.
                </p>
                <div className="mt-4 overflow-x-auto">
                  <table className="w-full min-w-[480px] text-left text-sm">
                    <thead>
                      <tr className="border-b border-slate-800 text-xs uppercase tracking-wide text-slate-500">
                        <th scope="col" className="py-2 pr-4 font-semibold">
                          Member
                        </th>
                        <th scope="col" className="py-2 pr-4 font-semibold">
                          Completed in range
                        </th>
                        <th scope="col" className="py-2 pr-4 font-semibold">
                          Currently open
                        </th>
                        <th scope="col" className="py-2 font-semibold">
                          Overdue
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800/60">
                      {data.members.map((member) => (
                        <tr key={member.userId}>
                          <td className="py-2 pr-4 font-semibold text-slate-200">
                            {member.fullName}
                          </td>
                          <td className="py-2 pr-4 text-emerald-300">{member.completedInRange}</td>
                          <td className="py-2 pr-4 text-slate-300">{member.openTasks}</td>
                          <td
                            className={`py-2 ${member.overdueTasks > 0 ? 'text-rose-400' : 'text-slate-500'}`}
                          >
                            {member.overdueTasks}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            </>
          )}

          <p className="mt-6 text-xs leading-5 text-slate-500">
            Rules: a task counts as completed while it sits in a Done column; overdue means an open
            task whose due date is before today ({today}) in your saved time zone. Archived tasks
            and projects are excluded. Trend charts use the selected date range; all other figures
            reflect the current state.
          </p>
        </>
      )}
    </main>
  );
}
