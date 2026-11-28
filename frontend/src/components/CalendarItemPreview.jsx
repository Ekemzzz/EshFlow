import { Link } from 'react-router-dom';
import { formatDate } from '../lib/format-date';
import { priorityClasses, priorityLabels } from '../lib/task-meta';

const kindLabels = { task: 'Task', milestone: 'Milestone', project: 'Project deadline' };

// Lightweight preview shown when a calendar entry is clicked; the full task
// thread lives on the project board.
export function CalendarItemPreview({ item, today, onClose }) {
  const { kind, raw, projectName, projectId, date, overdue } = item;
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4"
      role="dialog"
      aria-modal="true"
      aria-label={`${kindLabels[kind]} preview`}
      onClick={onClose}
    >
      <div
        className="w-full max-w-md rounded-2xl border border-slate-700 bg-slate-900 p-6"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-indigo-400">
              {kindLabels[kind]}
            </p>
            <h2 className="mt-1 text-xl font-bold text-slate-100">{raw.title ?? raw.name}</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close preview"
            className="rounded-lg border border-slate-700 px-2 py-1 text-sm text-slate-400 hover:border-slate-500 hover:text-white"
          >
            ✕
          </button>
        </div>

        <dl className="mt-4 space-y-2 text-sm">
          <div className="flex justify-between gap-3">
            <dt className="text-slate-500">Due</dt>
            <dd className={`font-semibold ${overdue ? 'text-rose-400' : 'text-slate-200'}`}>
              {formatDate(date)}
              {overdue && ' · Overdue'}
            </dd>
          </div>
          <div className="flex justify-between gap-3">
            <dt className="text-slate-500">Project</dt>
            <dd className="font-semibold text-slate-200">{projectName}</dd>
          </div>
          {kind === 'task' && (
            <>
              <div className="flex justify-between gap-3">
                <dt className="text-slate-500">Priority</dt>
                <dd>
                  <span
                    className={`rounded-full border px-2 py-0.5 text-xs font-semibold ${priorityClasses[raw.priority]}`}
                  >
                    {priorityLabels[raw.priority]}
                  </span>
                </dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-slate-500">Assignee</dt>
                <dd className="font-semibold text-slate-200">{raw.assigneeName ?? 'Unassigned'}</dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-slate-500">Status</dt>
                <dd className="font-semibold text-slate-200">
                  {raw.isDone ? 'Done' : raw.columnName}
                  {raw.isDone && raw.completedAt ? ` · ${formatDate(raw.completedAt)}` : ''}
                </dd>
              </div>
            </>
          )}
          {kind === 'milestone' && (
            <div className="flex justify-between gap-3">
              <dt className="text-slate-500">Status</dt>
              <dd className="font-semibold text-slate-200">
                {raw.completedAt ? `Completed · ${formatDate(raw.completedAt)}` : 'Upcoming'}
              </dd>
            </div>
          )}
        </dl>

        {raw.description && (
          <p className="mt-4 whitespace-pre-wrap text-sm leading-6 text-slate-400">
            {raw.description}
          </p>
        )}

        <div className="mt-6 flex justify-end gap-3">
          <Link
            to={`/projects/${projectId}`}
            className="rounded-xl bg-indigo-500 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-400"
            onClick={onClose}
          >
            Open project
          </Link>
        </div>
        <p className="mt-3 text-right text-xs text-slate-600">Today in your zone: {today}</p>
      </div>
    </div>
  );
}
