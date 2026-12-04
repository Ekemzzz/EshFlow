import { useState } from 'react';
import { Link } from 'react-router-dom';
import { priorityLabels, priorityOptions } from '../lib/task-meta';
import { Button } from './Button';
import { FormField, inputClass } from './FormField';

// The card shows what the server resolved, not what the model said: names, a
// formatted date, a priority chip. Every field is editable, and Apply stays off
// while anything is still a guess.

function formatDay(value) {
  if (!value) return '';
  const date = new Date(`${value}T00:00:00Z`);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat('en-GB', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
  }).format(date);
}

export function AssistantActionCard({ action, busy, onApply, onDiscard, loadColumns }) {
  const [fields, setFields] = useState(action.fields);
  const [columns, setColumns] = useState(action.options?.columns ?? []);
  const [switching, setSwitching] = useState(false);
  const [failure, setFailure] = useState('');

  const isCreate = action.kind === 'create_task';
  const options = action.options ?? {};
  const patch = (next) => {
    setFailure('');
    setFields((previous) => ({ ...previous, ...next }));
  };

  const missing = isCreate
    ? !fields.projectId || !fields.columnId || !fields.title.trim() || fields.title.length > 200
    : !fields.columnId;

  if (action.status === 'applied') {
    return (
      <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3 py-2.5 text-sm text-emerald-200">
        <p>{isCreate ? 'Task created.' : 'Task moved.'}</p>
        <Link
          to={`/projects/${action.projectId ?? fields.projectId}`}
          className="mt-1 inline-block text-emerald-300 underline decoration-emerald-500/40"
        >
          Open the board
        </Link>
      </div>
    );
  }

  if (action.status === 'discarded') {
    return (
      <p className="rounded-xl border border-slate-800 bg-slate-900/40 px-3 py-2 text-sm text-slate-500">
        {isCreate ? 'Task discarded.' : 'Move discarded.'} Nothing was changed.
      </p>
    );
  }

  async function changeProject(option) {
    patch({ projectId: option.value, projectName: option.name, columnId: null, columnName: null });
    if (!option.value) return;
    setSwitching(true);
    try {
      const next = await loadColumns(option.value);
      setColumns(next);
      const first = next[0];
      if (first) patch({ columnId: first.id, columnName: first.name });
    } catch {
      setColumns([]);
      setFailure('The columns for that project could not be loaded. Pick it again.');
    } finally {
      setSwitching(false);
    }
  }

  return (
    <div className="space-y-3 rounded-xl border border-indigo-500/30 bg-indigo-500/5 p-3">
      <div className="flex items-center gap-2">
        <p className="text-xs font-semibold uppercase tracking-wide text-indigo-300">
          {isCreate ? 'New task' : 'Move task'}
        </p>
        <span className="ml-auto text-xs text-slate-500">Needs your confirmation</span>
      </div>

      {action.reason && <p className="text-xs text-slate-400">{action.reason}</p>}

      {action.unresolved?.length > 0 && (
        <p className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-2.5 py-2 text-xs text-amber-200">
          Choose the {action.unresolved.join(' and ')} before applying — the assistant could not
          work it out.
        </p>
      )}

      {isCreate ? (
        <>
          <FormField label="Title" htmlFor={`title-${action.id}`}>
            <input
              id={`title-${action.id}`}
              className={inputClass}
              value={fields.title}
              maxLength={200}
              onChange={(event) => patch({ title: event.target.value })}
            />
          </FormField>

          <div className="grid gap-3 sm:grid-cols-2">
            <FormField label="Project" htmlFor={`project-${action.id}`}>
              <select
                id={`project-${action.id}`}
                className={inputClass}
                value={fields.projectId ?? ''}
                onChange={(event) =>
                  changeProject({
                    value: event.target.value,
                    name: event.target.selectedOptions[0]?.text ?? '',
                  })
                }
              >
                <option value="">Choose a project</option>
                {(options.projects ?? []).map((project) => (
                  <option key={project.id} value={project.id}>
                    {project.name}
                  </option>
                ))}
              </select>
            </FormField>

            <FormField label="Column" htmlFor={`column-${action.id}`}>
              <select
                id={`column-${action.id}`}
                className={inputClass}
                disabled={!fields.projectId || switching}
                value={fields.columnId ?? ''}
                onChange={(event) =>
                  patch({
                    columnId: event.target.value,
                    columnName: event.target.selectedOptions[0]?.text ?? null,
                  })
                }
              >
                <option value="">{switching ? 'Loading…' : 'Choose a column'}</option>
                {columns.map((column) => (
                  <option key={column.id} value={column.id}>
                    {column.name}
                  </option>
                ))}
              </select>
            </FormField>
          </div>

          <FormField label="Description (optional)" htmlFor={`description-${action.id}`}>
            <textarea
              id={`description-${action.id}`}
              rows={2}
              className={inputClass}
              value={fields.description ?? ''}
              maxLength={2000}
              onChange={(event) => patch({ description: event.target.value })}
            />
          </FormField>

          <div className="grid gap-3 sm:grid-cols-3">
            <FormField label="Assignee" htmlFor={`assignee-${action.id}`}>
              <select
                id={`assignee-${action.id}`}
                className={inputClass}
                value={fields.assigneeId ?? ''}
                onChange={(event) =>
                  patch({
                    assigneeId: event.target.value || null,
                    assigneeName: event.target.value
                      ? (event.target.selectedOptions[0]?.text ?? null)
                      : null,
                  })
                }
              >
                <option value="">Unassigned</option>
                {(options.assignees ?? []).map((member) => (
                  <option key={member.id} value={member.id}>
                    {member.name}
                  </option>
                ))}
              </select>
            </FormField>

            <FormField label="Priority" htmlFor={`priority-${action.id}`}>
              <select
                id={`priority-${action.id}`}
                className={inputClass}
                value={fields.priority ?? 'medium'}
                onChange={(event) => patch({ priority: event.target.value })}
              >
                {priorityOptions.map((option) => (
                  <option key={option} value={option}>
                    {priorityLabels[option]}
                  </option>
                ))}
              </select>
            </FormField>

            <FormField label="Deadline" htmlFor={`due-${action.id}`}>
              <input
                id={`due-${action.id}`}
                type="date"
                className={inputClass}
                value={fields.dueDate ?? ''}
                onChange={(event) => patch({ dueDate: event.target.value || null })}
              />
            </FormField>
          </div>

          {fields.dueDate && (
            <p className="text-xs text-slate-500">Due {formatDay(fields.dueDate)}</p>
          )}
        </>
      ) : (
        <>
          <p className="text-sm text-slate-200">{fields.taskTitle}</p>
          <p className="text-xs text-slate-500">
            In {fields.projectName}
            {fields.fromColumnName ? `, currently ${fields.fromColumnName}` : ''}
          </p>
          <FormField label="Move to column" htmlFor={`column-${action.id}`}>
            <select
              id={`column-${action.id}`}
              className={inputClass}
              value={fields.columnId ?? ''}
              onChange={(event) =>
                patch({
                  columnId: event.target.value,
                  columnName: event.target.selectedOptions[0]?.text ?? null,
                })
              }
            >
              <option value="">Choose a column</option>
              {columns.map((column) => (
                <option key={column.id} value={column.id}>
                  {column.name}
                </option>
              ))}
            </select>
          </FormField>
        </>
      )}

      {failure && (
        <p className="text-xs text-rose-400" role="alert">
          {failure}
        </p>
      )}
      {action.status === 'failed' && (
        <p className="text-xs text-rose-400" role="alert">
          That could not be applied. The card is still here to retry.
        </p>
      )}

      <div className="flex gap-2">
        <Button
          type="button"
          disabled={missing || busy}
          loading={busy}
          onClick={() => onApply(action, fields)}
          className="px-3 py-2 text-sm"
        >
          Apply
        </Button>
        <Button
          type="button"
          onClick={() => onDiscard(action.id)}
          className="bg-slate-700 px-3 py-2 text-sm hover:bg-slate-600"
        >
          Discard
        </Button>
      </div>
    </div>
  );
}
