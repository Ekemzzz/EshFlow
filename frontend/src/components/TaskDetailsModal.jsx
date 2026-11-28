import { useAuth } from '../features/auth/use-auth';
import { formatDate, isDueSoon, isOverdue } from '../lib/format-date';
import { priorityClasses, priorityLabels } from '../lib/task-meta';
import { ActivityFeed } from './ActivityFeed';
import { Alert } from './Alert';
import { AttachmentsSection } from './AttachmentsSection';
import { Button } from './Button';
import { CommentsSection } from './CommentsSection';
import { inputClass } from './FormField';
import { Modal } from './Modal';

export function TaskDetailsModal({
  details,
  workspaceId,
  projectId,
  columns,
  members,
  role,
  canManage,
  busy,
  actionError,
  onEdit,
  onArchiveToggle,
  onMove,
  onClose,
}) {
  const { user } = useAuth();
  const { task, columnName, activity } = details;
  const overdue = !task.archivedAt && isOverdue(task.dueDate);
  const dueSoon = !task.archivedAt && isDueSoon(task.dueDate);
  const currentColumn = columns.find((column) => column.id === task.columnId);
  const columnTaskCount = currentColumn?.taskCount ?? 0;

  return (
    <Modal title={task.title} onClose={onClose}>
      <div className="space-y-5">
        <div className="flex flex-wrap items-center gap-2">
          <span
            className={`rounded-full border px-2 py-0.5 text-xs font-semibold ${priorityClasses[task.priority]}`}
          >
            {priorityLabels[task.priority]}
          </span>
          <span className="rounded-full border border-slate-700 px-2 py-0.5 text-xs font-semibold text-slate-300">
            {columnName}
          </span>
          {task.completedAt && (
            <span className="rounded-full border border-emerald-500/40 bg-emerald-500/10 px-2 py-0.5 text-xs font-semibold text-emerald-300">
              Completed {formatDate(task.completedAt)}
            </span>
          )}
          {task.archivedAt && (
            <span className="rounded-full border border-slate-700 px-2 py-0.5 text-xs font-semibold text-slate-400">
              Archived
            </span>
          )}
        </div>

        {actionError && <Alert>{actionError}</Alert>}

        {task.description && <p className="leading-7 text-slate-300">{task.description}</p>}

        <dl className="grid gap-4 text-sm sm:grid-cols-2">
          <div>
            <dt className="text-slate-500">Assignee</dt>
            <dd className="mt-1 font-semibold text-slate-200">
              {task.assigneeName ?? 'Unassigned'}
            </dd>
          </div>
          <div>
            <dt className="text-slate-500">Deadline</dt>
            <dd
              className={`mt-1 font-semibold ${overdue ? 'text-rose-400' : dueSoon ? 'text-amber-300' : 'text-slate-200'}`}
            >
              {task.dueDate ? formatDate(task.dueDate) : 'No deadline'}
              {overdue && ' · Overdue'}
              {!overdue && dueSoon && ' · Due soon'}
            </dd>
          </div>
          <div>
            <dt className="text-slate-500">Created by</dt>
            <dd className="mt-1 font-semibold text-slate-200">
              {task.createdByName ?? 'Unknown'} · {formatDate(task.createdAt)}
            </dd>
          </div>
        </dl>

        {canManage && !task.archivedAt && (
          <div className="rounded-xl border border-slate-800 bg-slate-950/50 p-4">
            <h3 className="text-sm font-semibold text-slate-300">Move task</h3>
            <p className="mt-1 text-xs text-slate-500">
              Works without dragging — handy on touch screens and keyboards.
            </p>
            <div className="mt-3 flex flex-wrap items-center gap-3">
              <select
                value={task.columnId}
                onChange={(event) => onMove(event.target.value)}
                disabled={busy}
                aria-label="Move to column"
                className={`${inputClass} mt-0 w-auto py-2`}
              >
                {columns.map((column) => (
                  <option key={column.id} value={column.id}>
                    {column.name}
                  </option>
                ))}
              </select>
              <Button
                type="button"
                disabled={busy || task.position <= 0}
                onClick={() => onMove(task.columnId, task.position - 1)}
                className="bg-slate-700 hover:bg-slate-600"
              >
                ↑ Move up
              </Button>
              <Button
                type="button"
                disabled={busy || task.position >= columnTaskCount - 1}
                onClick={() => onMove(task.columnId, task.position + 1)}
                className="bg-slate-700 hover:bg-slate-600"
              >
                ↓ Move down
              </Button>
            </div>
          </div>
        )}

        {canManage && (
          <div className="flex justify-end gap-3">
            <Button type="button" onClick={onEdit} className="bg-slate-700 hover:bg-slate-600">
              Edit
            </Button>
            <Button type="button" loading={busy} onClick={onArchiveToggle}>
              {task.archivedAt ? 'Restore' : 'Archive'}
            </Button>
          </div>
        )}

        <CommentsSection
          workspaceId={workspaceId}
          projectId={projectId}
          taskId={task.id}
          members={members}
          role={role}
          currentUserId={user.id}
        />

        <AttachmentsSection
          workspaceId={workspaceId}
          projectId={projectId}
          taskId={task.id}
          role={role}
          currentUserId={user.id}
        />

        <div>
          <h3 className="text-sm font-semibold uppercase tracking-wide text-slate-400">Activity</h3>
          <ActivityFeed entries={activity} />
        </div>
      </div>
    </Modal>
  );
}
