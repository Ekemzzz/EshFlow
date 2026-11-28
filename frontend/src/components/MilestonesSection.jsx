import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import * as milestoneService from '../features/projects/milestone-service';
import { dateKey, formatDate, isOverdue } from '../lib/format-date';
import { Alert } from './Alert';
import { Button } from './Button';
import { inputClass } from './FormField';

export function MilestonesSection({ workspaceId, projectId, canManage, today }) {
  const queryClient = useQueryClient();
  const [draft, setDraft] = useState({ title: '', dueDate: '', description: '' });
  const [editingId, setEditingId] = useState(null);
  const [editDraft, setEditDraft] = useState({ title: '', dueDate: '', description: '' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const milestonesKey = ['milestones', projectId];
  const milestonesQuery = useQuery({
    queryKey: milestonesKey,
    queryFn: () => milestoneService.listMilestones(workspaceId, projectId),
  });
  const milestones = milestonesQuery.data?.milestones ?? [];

  function refresh() {
    queryClient.invalidateQueries({ queryKey: milestonesKey });
    queryClient.invalidateQueries({ queryKey: ['dashboard', workspaceId] });
    queryClient.invalidateQueries({ queryKey: ['calendar', workspaceId] });
  }

  async function run(action) {
    setBusy(true);
    setError('');
    try {
      await action();
      refresh();
      return true;
    } catch (actionError) {
      setError(actionError.message);
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function handleAdd(event) {
    event.preventDefault();
    if (!draft.title.trim() || !draft.dueDate) return;
    const ok = await run(() =>
      milestoneService.createMilestone(workspaceId, projectId, {
        title: draft.title,
        dueDate: draft.dueDate,
        ...(draft.description.trim() ? { description: draft.description } : {}),
      }),
    );
    if (ok) setDraft({ title: '', dueDate: '', description: '' });
  }

  function startEdit(milestone) {
    setEditingId(milestone.id);
    setEditDraft({
      title: milestone.title,
      dueDate: dateKey(milestone.dueDate),
      description: milestone.description ?? '',
    });
  }

  async function handleSaveEdit(milestoneId) {
    if (!editDraft.title.trim() || !editDraft.dueDate) return;
    const ok = await run(() =>
      milestoneService.updateMilestone(workspaceId, projectId, milestoneId, {
        title: editDraft.title,
        dueDate: editDraft.dueDate,
        description: editDraft.description,
      }),
    );
    if (ok) setEditingId(null);
  }

  async function handleToggle(milestone) {
    await run(() =>
      milestoneService.updateMilestone(workspaceId, projectId, milestone.id, {
        completed: !milestone.completedAt,
      }),
    );
  }

  async function handleDelete(milestoneId) {
    if (!window.confirm('Delete this milestone?')) return;
    await run(() => milestoneService.deleteMilestone(workspaceId, projectId, milestoneId));
  }

  return (
    <section className="mt-8 rounded-2xl border border-slate-800 bg-slate-900 p-6">
      <h2 className="text-lg font-semibold">Milestones</h2>
      {error && (
        <div className="mt-3">
          <Alert>{error}</Alert>
        </div>
      )}
      {milestonesQuery.isPending ? (
        <p className="mt-3 text-sm text-slate-500" role="status">
          Loading milestones…
        </p>
      ) : milestones.length === 0 ? (
        <p className="mt-3 text-sm text-slate-500">
          No milestones yet. Add checkpoints to track key dates on the calendar.
        </p>
      ) : (
        <ul className="mt-4 divide-y divide-slate-800">
          {milestones.map((milestone) => {
            const overdue = !milestone.completedAt && isOverdue(milestone.dueDate, today);
            return (
              <li key={milestone.id} className="py-3">
                {editingId === milestone.id ? (
                  <div className="space-y-2">
                    <input
                      className={inputClass}
                      value={editDraft.title}
                      onChange={(event) =>
                        setEditDraft((current) => ({ ...current, title: event.target.value }))
                      }
                      aria-label="Milestone title"
                      maxLength={200}
                    />
                    <input
                      type="date"
                      className={inputClass}
                      value={editDraft.dueDate}
                      onChange={(event) =>
                        setEditDraft((current) => ({ ...current, dueDate: event.target.value }))
                      }
                      aria-label="Milestone due date"
                    />
                    <textarea
                      className={inputClass}
                      rows={2}
                      value={editDraft.description}
                      onChange={(event) =>
                        setEditDraft((current) => ({
                          ...current,
                          description: event.target.value,
                        }))
                      }
                      aria-label="Milestone description"
                      placeholder="Optional description"
                      maxLength={2000}
                    />
                    <div className="flex gap-2">
                      <Button
                        type="button"
                        loading={busy}
                        onClick={() => handleSaveEdit(milestone.id)}
                        className="px-3 py-1.5 text-sm"
                      >
                        Save
                      </Button>
                      <Button
                        type="button"
                        onClick={() => setEditingId(null)}
                        className="bg-slate-700 px-3 py-1.5 text-sm hover:bg-slate-600"
                      >
                        Cancel
                      </Button>
                    </div>
                  </div>
                ) : (
                  <div className="flex items-center gap-3 text-sm">
                    {canManage && (
                      <input
                        type="checkbox"
                        checked={Boolean(milestone.completedAt)}
                        onChange={() => handleToggle(milestone)}
                        disabled={busy}
                        aria-label={`Mark ${milestone.title} ${milestone.completedAt ? 'incomplete' : 'complete'}`}
                        className="h-4 w-4 rounded border-slate-600 bg-slate-950 text-emerald-500"
                      />
                    )}
                    <div className="min-w-0">
                      <p
                        className={`truncate font-semibold ${
                          milestone.completedAt ? 'text-slate-500 line-through' : 'text-slate-200'
                        }`}
                      >
                        {milestone.title}
                      </p>
                      {milestone.description && (
                        <p className="truncate text-xs text-slate-500">{milestone.description}</p>
                      )}
                    </div>
                    <span
                      className={`ml-auto shrink-0 text-xs font-semibold ${
                        overdue ? 'text-rose-400' : 'text-slate-400'
                      }`}
                    >
                      {formatDate(milestone.dueDate)}
                      {overdue && ' · Overdue'}
                      {milestone.completedAt && ' · Done'}
                    </span>
                    {canManage && (
                      <div className="flex shrink-0 gap-2">
                        <button
                          type="button"
                          onClick={() => startEdit(milestone)}
                          className="text-xs font-semibold text-indigo-400 hover:underline"
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDelete(milestone.id)}
                          className="text-xs font-semibold text-rose-400 hover:underline"
                        >
                          Delete
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}

      {canManage && (
        <form onSubmit={handleAdd} className="mt-4 space-y-2">
          <div className="flex flex-wrap gap-2">
            <input
              className={`${inputClass} flex-1`}
              value={draft.title}
              onChange={(event) =>
                setDraft((current) => ({ ...current, title: event.target.value }))
              }
              placeholder="New milestone title"
              aria-label="New milestone title"
              maxLength={200}
            />
            <input
              type="date"
              className={inputClass}
              value={draft.dueDate}
              onChange={(event) =>
                setDraft((current) => ({ ...current, dueDate: event.target.value }))
              }
              aria-label="New milestone due date"
            />
            <Button type="submit" loading={busy} className="px-4 py-2 text-sm">
              Add
            </Button>
          </div>
        </form>
      )}
    </section>
  );
}
