import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Alert } from '../components/Alert';
import { Button } from '../components/Button';
import { CalendarItemPreview } from '../components/CalendarItemPreview';
import { useAuth } from '../features/auth/use-auth';
import { useWorkspaces } from '../features/workspaces/use-workspaces';
import * as projectService from '../features/projects/project-service';
import * as workspaceService from '../features/workspaces/workspace-service';
import {
  daysBetween,
  monthBounds,
  monthGridRange,
  monthLabel,
  shiftMonth,
} from '../lib/calendar-utils';
import { dateKey, formatDate } from '../lib/format-date';

const weekdays = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const kindLabels = { task: 'Task', milestone: 'Milestone', project: 'Project' };
const selectClass =
  'rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-200 focus:border-indigo-400 focus:outline-none';

function chipClass(item) {
  if (item.overdue) return 'border-rose-500/50 bg-rose-500/10 text-rose-300';
  if (item.done) return 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300 line-through';
  if (item.kind === 'milestone') return 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300';
  if (item.kind === 'project') return 'border-sky-500/40 bg-sky-500/10 text-sky-300';
  return 'border-indigo-500/40 bg-indigo-500/10 text-indigo-300';
}

function ItemRow({ item, onOpen }) {
  return (
    <button
      type="button"
      onClick={() => onOpen(item)}
      className="flex w-full items-center gap-3 rounded-lg px-2 py-2 text-left text-sm hover:bg-slate-800/60"
    >
      <span
        className={`shrink-0 rounded-full border px-2 py-0.5 text-xs font-semibold ${chipClass(item)}`}
      >
        {kindLabels[item.kind]}
      </span>
      <span
        className={`truncate font-semibold ${item.done ? 'text-slate-500 line-through' : 'text-slate-200'}`}
      >
        {item.raw.title ?? item.raw.name}
      </span>
      <span className="ml-auto shrink-0 text-xs text-slate-500">
        {item.projectName}
        {item.raw.assigneeName ? ` · ${item.raw.assigneeName}` : ''}
        {item.overdue && <span className="font-semibold text-rose-400"> · Overdue</span>}
      </span>
    </button>
  );
}

export default function CalendarPage() {
  const { user } = useAuth();
  const { selectedWorkspace } = useWorkspaces();
  const workspaceId = selectedWorkspace.id;
  const now = new Date();
  const [month, setMonth] = useState({ year: now.getFullYear(), month: now.getMonth() });
  const [view, setView] = useState('month');
  const [projectId, setProjectId] = useState('');
  const [assigneeId, setAssigneeId] = useState('');
  const [includeCompleted, setIncludeCompleted] = useState(false);
  const [selectedDay, setSelectedDay] = useState(null);
  const [preview, setPreview] = useState(null);

  const range =
    view === 'month'
      ? monthGridRange(month.year, month.month)
      : monthBounds(month.year, month.month);
  const calendarQuery = useQuery({
    queryKey: [
      'calendar',
      workspaceId,
      range.from,
      range.to,
      projectId,
      assigneeId,
      includeCompleted,
    ],
    queryFn: () =>
      workspaceService.getCalendar(workspaceId, {
        from: range.from,
        to: range.to,
        projectId: projectId || undefined,
        assigneeId: assigneeId || undefined,
        includeCompleted,
      }),
  });
  const projectsQuery = useQuery({
    queryKey: ['projects-list', workspaceId],
    queryFn: () => projectService.listProjects(workspaceId),
  });
  const membersQuery = useQuery({
    queryKey: ['workspace-members', workspaceId],
    queryFn: () => workspaceService.getWorkspace(workspaceId),
  });

  const data = calendarQuery.data;
  const today = data?.today ?? dateKey(new Date());
  const items = useMemo(() => {
    if (!data) return [];
    const normalize = (kind, raw, itemProjectId, projectName, done) => {
      const date = dateKey(raw.dueDate);
      return {
        kind,
        id: raw.id,
        raw,
        date,
        projectId: itemProjectId,
        projectName,
        done,
        overdue: !done && date < today,
      };
    };
    return [
      ...data.tasks.map((task) =>
        normalize('task', task, task.projectId, task.projectName, task.isDone),
      ),
      ...data.milestones.map((milestone) =>
        normalize(
          'milestone',
          milestone,
          milestone.projectId,
          milestone.projectName,
          Boolean(milestone.completedAt),
        ),
      ),
      ...data.projects.map((project) =>
        normalize('project', project, project.id, project.name, false),
      ),
    ].sort((a, b) => a.date.localeCompare(b.date));
  }, [data, today]);

  const byDay = useMemo(() => {
    const map = new Map();
    for (const item of items) {
      if (!map.has(item.date)) map.set(item.date, []);
      map.get(item.date).push(item);
    }
    return map;
  }, [items]);

  const gridDays = daysBetween(range.from, range.to);
  const monthKey = `${month.year}-${String(month.month + 1).padStart(2, '0')}`;
  const agendaDays = daysBetween(
    monthBounds(month.year, month.month).from,
    monthBounds(month.year, month.month).to,
  ).filter((day) => byDay.has(day));

  function goToday() {
    const current = new Date();
    setMonth({ year: current.getFullYear(), month: current.getMonth() });
    setSelectedDay(dateKey(current));
  }

  return (
    <main className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
      <div className="flex flex-wrap items-center gap-3">
        <div className="mr-auto">
          <p className="break-words text-sm font-semibold uppercase tracking-[0.2em] text-indigo-400">
            {selectedWorkspace.name}
          </p>
          <h1 className="mt-2 text-3xl font-bold tracking-tight">
            {monthLabel(month.year, month.month)}
          </h1>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            aria-label="Previous month"
            onClick={() => setMonth(shiftMonth(month.year, month.month, -1))}
            className="rounded-lg border border-slate-700 px-3 py-2 text-sm text-slate-300 hover:border-slate-500"
          >
            ←
          </button>
          <button
            type="button"
            onClick={goToday}
            className="rounded-lg border border-slate-700 px-3 py-2 text-sm text-slate-300 hover:border-slate-500"
          >
            Today
          </button>
          <button
            type="button"
            aria-label="Next month"
            onClick={() => setMonth(shiftMonth(month.year, month.month, 1))}
            className="rounded-lg border border-slate-700 px-3 py-2 text-sm text-slate-300 hover:border-slate-500"
          >
            →
          </button>
        </div>
        <div className="flex rounded-xl border border-slate-700 p-1">
          {['month', 'agenda'].map((option) => (
            <button
              key={option}
              type="button"
              onClick={() => setView(option)}
              className={`rounded-lg px-3 py-1.5 text-sm font-semibold capitalize ${
                view === option
                  ? 'bg-indigo-500/20 text-indigo-300'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              {option}
            </button>
          ))}
        </div>
      </div>

      <div className="mt-5 flex flex-wrap items-center gap-3">
        <select
          aria-label="Filter by project"
          className={selectClass}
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
        <select
          aria-label="Filter by assignee"
          className={selectClass}
          value={assigneeId}
          onChange={(event) => setAssigneeId(event.target.value)}
        >
          <option value="">Everyone</option>
          <option value="unassigned">Unassigned</option>
          {(membersQuery.data?.members ?? []).map((member) => (
            <option key={member.userId} value={member.userId}>
              {member.fullName}
            </option>
          ))}
        </select>
        <label className="flex items-center gap-2 text-sm text-slate-400">
          <input
            type="checkbox"
            checked={includeCompleted}
            onChange={(event) => setIncludeCompleted(event.target.checked)}
            className="h-4 w-4 rounded border-slate-600 bg-slate-950 text-indigo-500"
          />
          Show completed
        </label>
        <span className="ml-auto text-xs text-slate-500">
          Deadlines are calendar dates · today in your zone ({user.timezone}): {today}
        </span>
      </div>

      {calendarQuery.isPending && (
        <p className="mt-8 text-sm text-slate-500" role="status">
          Loading calendar…
        </p>
      )}
      {calendarQuery.error && (
        <div className="mt-8 space-y-4">
          <Alert>{calendarQuery.error.message}</Alert>
          <Button type="button" onClick={() => calendarQuery.refetch()}>
            Retry
          </Button>
        </div>
      )}

      {data && view === 'month' && (
        <section className="mt-6 overflow-hidden rounded-2xl border border-slate-800 bg-slate-900">
          <div className="grid grid-cols-7 border-b border-slate-800 text-center text-xs font-semibold uppercase tracking-wide text-slate-500">
            {weekdays.map((day) => (
              <div key={day} className="py-2">
                {day}
              </div>
            ))}
          </div>
          <div className="grid grid-cols-7">
            {gridDays.map((day) => {
              const dayItems = byDay.get(day) ?? [];
              const inMonth = day.slice(0, 7) === monthKey;
              const isToday = day === today;
              return (
                <div
                  key={day}
                  className={`min-h-24 border-b border-r border-slate-800 p-1.5 ${
                    inMonth ? 'bg-slate-900' : 'bg-slate-950/60'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => setSelectedDay(day)}
                    aria-label={`Show ${day}`}
                    className={`mb-1 inline-flex h-6 w-6 items-center justify-center rounded-full text-xs font-semibold ${
                      isToday
                        ? 'bg-indigo-500 text-white'
                        : inMonth
                          ? 'text-slate-300 hover:bg-slate-800'
                          : 'text-slate-600 hover:bg-slate-800'
                    }`}
                  >
                    {Number(day.slice(8, 10))}
                  </button>
                  <div className="space-y-1">
                    {dayItems.slice(0, 3).map((item) => (
                      <button
                        key={`${item.kind}-${item.id}`}
                        type="button"
                        onClick={() => setPreview(item)}
                        title={item.raw.title ?? item.raw.name}
                        className={`block w-full truncate rounded border px-1 py-0.5 text-left text-[11px] font-medium ${chipClass(item)}`}
                      >
                        {item.raw.title ?? item.raw.name}
                      </button>
                    ))}
                    {dayItems.length > 3 && (
                      <button
                        type="button"
                        onClick={() => setSelectedDay(day)}
                        className="block w-full rounded px-1 text-left text-[11px] font-semibold text-slate-400 hover:text-indigo-300"
                      >
                        +{dayItems.length - 3} more
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {data && view === 'agenda' && (
        <section className="mt-6 rounded-2xl border border-slate-800 bg-slate-900 p-6">
          {agendaDays.length === 0 ? (
            <p className="text-sm text-slate-500">
              Nothing due this month with the current filters.
            </p>
          ) : (
            <div className="space-y-6">
              {agendaDays.map((day) => (
                <div key={day}>
                  <h2
                    className={`text-sm font-semibold ${day === today ? 'text-indigo-300' : 'text-slate-300'}`}
                  >
                    {formatDate(day)}
                    {day === today && ' · Today'}
                    <span className="ml-2 text-xs font-normal text-slate-500">
                      {byDay.get(day).length} item{byDay.get(day).length === 1 ? '' : 's'}
                    </span>
                  </h2>
                  <div className="mt-2 divide-y divide-slate-800/60">
                    {byDay.get(day).map((item) => (
                      <ItemRow key={`${item.kind}-${item.id}`} item={item} onOpen={setPreview} />
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {data && selectedDay && (
        <section className="mt-6 rounded-2xl border border-slate-800 bg-slate-900 p-6">
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-lg font-semibold">
              {formatDate(selectedDay)}
              {selectedDay === today && ' · Today'}
            </h2>
            <button
              type="button"
              onClick={() => setSelectedDay(null)}
              className="text-sm font-semibold text-indigo-400 hover:underline"
            >
              Close
            </button>
          </div>
          {(byDay.get(selectedDay) ?? []).length === 0 ? (
            <p className="mt-3 text-sm text-slate-500">Nothing due on this day.</p>
          ) : (
            <div className="mt-3 divide-y divide-slate-800/60">
              {(byDay.get(selectedDay) ?? []).map((item) => (
                <ItemRow key={`${item.kind}-${item.id}`} item={item} onOpen={setPreview} />
              ))}
            </div>
          )}
        </section>
      )}

      {data && items.length === 0 && view === 'month' && (
        <p className="mt-4 text-sm text-slate-500">
          No deadlines in this view. Add due dates to tasks, milestones, or projects to see them
          here.
        </p>
      )}

      {preview && (
        <CalendarItemPreview item={preview} today={today} onClose={() => setPreview(null)} />
      )}
    </main>
  );
}
