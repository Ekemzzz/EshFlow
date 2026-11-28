import { formatDate, isDueSoon, isOverdue } from '../lib/format-date';
import { priorityClasses, priorityLabels } from '../lib/task-meta';

export function TaskCard({ task, onOpen }) {
  const overdue = !task.archivedAt && isOverdue(task.dueDate);
  const dueSoon = !task.archivedAt && isDueSoon(task.dueDate);

  return (
    <button
      type="button"
      onClick={() => onOpen(task)}
      className="w-full rounded-xl border border-slate-800 bg-slate-950/60 p-4 text-left transition hover:border-indigo-500/50"
    >
      <div className="flex items-start justify-between gap-2">
        <p className="font-medium leading-6 text-slate-100">{task.title}</p>
        <span
          className={`shrink-0 rounded-full border px-2 py-0.5 text-xs font-semibold ${priorityClasses[task.priority]}`}
        >
          {priorityLabels[task.priority]}
        </span>
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500">
        <span>{task.assigneeName ?? 'Unassigned'}</span>
        {task.dueDate && (
          <span
            className={
              overdue
                ? 'font-semibold text-rose-400'
                : dueSoon
                  ? 'font-semibold text-amber-300'
                  : ''
            }
          >
            {formatDate(task.dueDate)}
            {overdue && ' · Overdue'}
            {!overdue && dueSoon && ' · Due soon'}
          </span>
        )}
        {task.archivedAt && <span className="font-semibold text-slate-400">Archived</span>}
      </div>
    </button>
  );
}
