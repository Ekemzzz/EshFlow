import { useEffect, useRef, useState } from 'react';
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  PointerSensor,
  closestCorners,
  useDroppable,
  useSensor,
  useSensors,
} from '@dnd-kit/core';
import {
  SortableContext,
  arrayMove,
  sortableKeyboardCoordinates,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable';
import { useAuth } from '../features/auth/use-auth';
import { canCreateTask, canManageTask } from '../features/workspaces/permissions';
import * as taskService from '../features/tasks/task-service';
import { priorityLabels, priorityOptions } from '../lib/task-meta';
import { Alert } from './Alert';
import { Button } from './Button';
import { inputClass } from './FormField';
import { SortableTaskCard } from './SortableTaskCard';
import { TaskCard } from './TaskCard';
import { TaskDetailsModal } from './TaskDetailsModal';
import { TaskFormModal } from './TaskFormModal';

const sortOptions = [
  { value: 'position', label: 'Board order' },
  { value: 'dueDate', label: 'Deadline' },
  { value: 'priority', label: 'Priority' },
  { value: 'createdAt', label: 'Newest first' },
];

const columnDroppableId = (columnId) => `column-${columnId}`;

// Keeps position fields dense (0..n-1) per column so the details modal's
// move-up/move-down controls always address the real server ordering.
function withDensePositions(tasks) {
  const counters = {};
  return tasks.map((task) => {
    counters[task.columnId] = (counters[task.columnId] ?? -1) + 1;
    return { ...task, position: counters[task.columnId] };
  });
}

function ColumnDropZone({ column, highlighted, children }) {
  const { setNodeRef } = useDroppable({ id: columnDroppableId(column.id) });
  return (
    <div
      ref={setNodeRef}
      className={`mt-3 min-h-16 space-y-3 rounded-xl ${highlighted ? 'bg-indigo-500/5' : ''}`}
    >
      {children}
    </div>
  );
}

export function ProjectBoard({ workspaceId, project, columns, members, role, onChanged }) {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [status, setStatus] = useState('active');
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [priority, setPriority] = useState('');
  const [assignee, setAssignee] = useState('');
  const [sort, setSort] = useState('position');

  const [creatingColumnId, setCreatingColumnId] = useState(null);
  const [editing, setEditing] = useState(null);
  const [selectedId, setSelectedId] = useState(null);
  const [actionBusy, setActionBusy] = useState(false);
  const [actionError, setActionError] = useState('');
  const [moveError, setMoveError] = useState('');

  const [activeTask, setActiveTask] = useState(null);
  const snapshotRef = useRef(null);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedSearch(search), 300);
    return () => clearTimeout(timer);
  }, [search]);

  // Socket events invalidate this key family, so collaborators' changes land
  // in the same cache the optimistic drag updates write to.
  const tasksKey = [
    'tasks',
    workspaceId,
    project.id,
    status,
    debouncedSearch,
    priority,
    assignee,
    sort,
  ];
  const tasksQuery = useQuery({
    queryKey: tasksKey,
    queryFn: () =>
      taskService.listTasks(workspaceId, project.id, {
        status,
        search: debouncedSearch,
        priority,
        assigneeId: assignee,
        sort,
      }),
    placeholderData: keepPreviousData,
  });
  const tasks = tasksQuery.data?.tasks ?? [];

  const detailsKey = ['task', workspaceId, project.id, selectedId];
  const detailsQuery = useQuery({
    queryKey: detailsKey,
    queryFn: () => taskService.getTask(workspaceId, project.id, selectedId),
    enabled: Boolean(selectedId),
  });
  const details = detailsQuery.data;

  const loading = tasksQuery.isPending;
  const canCreate = canCreateTask(role);
  const detailsLoading = Boolean(selectedId) && detailsQuery.isPending;

  // Dragging addresses absolute board positions, so it is only safe with the
  // full, unfiltered board in its natural order.
  const filtersActive = Boolean(debouncedSearch || priority || assignee);
  const dragEnabled =
    status === 'active' && sort === 'position' && !filtersActive && role !== 'viewer';

  function patchTasks(updater) {
    queryClient.setQueryData(tasksKey, (old) =>
      old ? { ...old, tasks: updater(old.tasks) } : old,
    );
  }

  function refreshEverything() {
    queryClient.invalidateQueries({ queryKey: ['tasks', workspaceId, project.id] });
    if (selectedId) {
      queryClient.invalidateQueries({ queryKey: ['task', workspaceId, project.id, selectedId] });
    }
    onChanged();
  }

  async function handleCreate(data) {
    await taskService.createTask(workspaceId, project.id, data);
    setCreatingColumnId(null);
    refreshEverything();
  }

  async function handleUpdate(data) {
    await taskService.updateTask(workspaceId, project.id, editing.id, data);
    setEditing(null);
    refreshEverything();
  }

  async function handleArchiveToggle() {
    setActionBusy(true);
    setActionError('');
    try {
      if (details.task.archivedAt) {
        await taskService.restoreTask(workspaceId, project.id, details.task.id);
      } else {
        await taskService.archiveTask(workspaceId, project.id, details.task.id);
      }
      refreshEverything();
    } catch (error) {
      setActionError(error.message);
    } finally {
      setActionBusy(false);
    }
  }

  // Keyboard/mobile alternative to dragging, driven from the details modal.
  async function handleMove(columnId, position) {
    setActionBusy(true);
    setActionError('');
    try {
      const body = position === undefined ? { columnId } : { columnId, position };
      const data = await taskService.moveTask(workspaceId, project.id, details.task.id, body);
      patchTasks((current) =>
        withDensePositions(current.map((task) => (task.id === data.task.id ? data.task : task))),
      );
      queryClient.invalidateQueries({ queryKey: detailsKey });
      onChanged();
    } catch (error) {
      setActionError(error.message);
      queryClient.invalidateQueries({ queryKey: ['tasks', workspaceId, project.id] });
    } finally {
      setActionBusy(false);
    }
  }

  function openTask(task) {
    setActionError('');
    setSelectedId(task.id);
  }

  function columnOf(overId) {
    if (typeof overId === 'string' && overId.startsWith('column-')) {
      return overId.slice('column-'.length);
    }
    return tasks.find((task) => task.id === overId)?.columnId;
  }

  function handleDragStart({ active }) {
    snapshotRef.current = tasks;
    setMoveError('');
    setActiveTask(tasks.find((task) => task.id === active.id) ?? null);
  }

  function handleDragOver({ active, over }) {
    if (!over) return;
    const overColumnId = columnOf(over.id);
    if (!overColumnId) return;
    patchTasks((current) => {
      const activeIndex = current.findIndex((task) => task.id === active.id);
      if (activeIndex === -1 || current[activeIndex].columnId === overColumnId) return current;
      const next = [...current];
      const [moved] = next.splice(activeIndex, 1);
      const overIndex = next.findIndex((task) => task.id === over.id);
      next.splice(overIndex === -1 ? next.length : overIndex, 0, {
        ...moved,
        columnId: overColumnId,
      });
      return withDensePositions(next);
    });
  }

  function restoreSnapshot() {
    if (snapshotRef.current) {
      const snapshot = snapshotRef.current;
      patchTasks(() => snapshot);
    }
  }

  function handleDragCancel() {
    restoreSnapshot();
    setActiveTask(null);
  }

  function handleDragEnd({ active, over }) {
    setActiveTask(null);
    if (!over) {
      restoreSnapshot();
      return;
    }
    const overColumnId = columnOf(over.id);
    if (!overColumnId) {
      restoreSnapshot();
      return;
    }

    let next = tasks.map((task) =>
      task.id === active.id ? { ...task, columnId: overColumnId } : task,
    );
    const activeIndex = next.findIndex((task) => task.id === active.id);
    const overIndex = next.findIndex((task) => task.id === over.id);
    if (overIndex !== -1 && activeIndex !== overIndex) {
      next = arrayMove(next, activeIndex, overIndex);
    }
    next = withDensePositions(next);
    const position = next
      .filter((task) => task.columnId === overColumnId)
      .findIndex((task) => task.id === active.id);
    patchTasks(() => next);

    taskService
      .moveTask(workspaceId, project.id, active.id, { columnId: overColumnId, position })
      .then((data) => {
        // Replace the optimistic copy with the authoritative server state.
        patchTasks((current) =>
          withDensePositions(current.map((task) => (task.id === data.task.id ? data.task : task))),
        );
        onChanged();
      })
      .catch((error) => {
        restoreSnapshot();
        setMoveError(error.message);
        queryClient.invalidateQueries({ queryKey: ['tasks', workspaceId, project.id] });
      });
  }

  const selectClass = `${inputClass} mt-0 w-auto py-2`;

  return (
    <section className="mt-8">
      <div className="flex flex-wrap items-center gap-3">
        <h2 className="mr-auto text-lg font-semibold">Tasks</h2>
        <div className="flex rounded-xl border border-slate-800 bg-slate-900 p-1">
          {['active', 'archived'].map((option) => (
            <button
              key={option}
              type="button"
              onClick={() => setStatus(option)}
              className={`rounded-lg px-3 py-1.5 text-sm font-medium capitalize ${
                status === option
                  ? 'bg-indigo-500/15 text-indigo-300'
                  : 'text-slate-400 hover:text-slate-100'
              }`}
            >
              {option}
            </button>
          ))}
        </div>
        {canCreate && status === 'active' && (
          <Button type="button" onClick={() => setCreatingColumnId(columns[0]?.id ?? null)}>
            New task
          </Button>
        )}
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-3">
        <input
          type="search"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          placeholder="Search tasks…"
          aria-label="Search tasks"
          className={`${inputClass} mt-0 max-w-xs py-2`}
        />
        <select
          value={priority}
          onChange={(event) => setPriority(event.target.value)}
          aria-label="Filter by priority"
          className={selectClass}
        >
          <option value="">All priorities</option>
          {priorityOptions.map((option) => (
            <option key={option} value={option}>
              {priorityLabels[option]}
            </option>
          ))}
        </select>
        <select
          value={assignee}
          onChange={(event) => setAssignee(event.target.value)}
          aria-label="Filter by assignee"
          className={selectClass}
        >
          <option value="">All assignees</option>
          <option value="unassigned">Unassigned</option>
          {members.map((member) => (
            <option key={member.userId} value={member.userId}>
              {member.fullName}
            </option>
          ))}
        </select>
        <select
          value={sort}
          onChange={(event) => setSort(event.target.value)}
          aria-label="Sort tasks"
          className={selectClass}
        >
          {sortOptions.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
      </div>

      {status === 'active' && !dragEnabled && role !== 'viewer' && (
        <p className="mt-3 text-xs text-slate-500">
          Dragging is paused while filters or a custom sort are active. You can still move tasks
          from their details panel.
        </p>
      )}
      {moveError && (
        <div className="mt-3">
          <Alert>Move failed: {moveError} The board was restored.</Alert>
        </div>
      )}

      <div className="mt-6">
        {loading && (
          <p className="text-sm text-slate-500" role="status">
            Loading tasks…
          </p>
        )}
        {!loading && tasksQuery.error && (
          <div className="space-y-4">
            <Alert>{tasksQuery.error.message}</Alert>
            <Button type="button" onClick={() => tasksQuery.refetch()}>
              Retry
            </Button>
          </div>
        )}
        {!loading && !tasksQuery.error && (
          <DndContext
            sensors={sensors}
            collisionDetection={closestCorners}
            onDragStart={handleDragStart}
            onDragOver={handleDragOver}
            onDragCancel={handleDragCancel}
            onDragEnd={handleDragEnd}
          >
            <div className="grid gap-5 lg:grid-cols-3">
              {columns.map((column) => {
                const columnTasks = tasks.filter((task) => task.columnId === column.id);
                return (
                  <div
                    key={column.id}
                    className="rounded-2xl border border-slate-800 bg-slate-900 p-4"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="font-semibold text-slate-200">
                        {column.name}
                        <span className="ml-2 text-sm font-normal text-slate-500">
                          {columnTasks.length}
                        </span>
                      </h3>
                      {canCreate && status === 'active' && (
                        <button
                          type="button"
                          onClick={() => setCreatingColumnId(column.id)}
                          aria-label={`Add task to ${column.name}`}
                          className="rounded-lg border border-slate-700 px-2 py-1 text-sm text-slate-300 hover:border-indigo-500/50 hover:text-white"
                        >
                          + Add
                        </button>
                      )}
                    </div>
                    <ColumnDropZone column={column} highlighted={activeTask !== null}>
                      <SortableContext
                        items={columnTasks.map((task) => task.id)}
                        strategy={verticalListSortingStrategy}
                      >
                        {columnTasks.length === 0 && (
                          <p className="rounded-xl border border-dashed border-slate-800 p-4 text-center text-sm text-slate-500">
                            No tasks
                          </p>
                        )}
                        {columnTasks.map((task) => (
                          <SortableTaskCard
                            key={task.id}
                            task={task}
                            onOpen={openTask}
                            disabled={!dragEnabled || !canManageTask(role, user.id, task)}
                          />
                        ))}
                      </SortableContext>
                    </ColumnDropZone>
                  </div>
                );
              })}
            </div>
            <DragOverlay>
              {activeTask ? <TaskCard task={activeTask} onOpen={() => {}} /> : null}
            </DragOverlay>
          </DndContext>
        )}
      </div>

      {creatingColumnId && (
        <TaskFormModal
          title="New task"
          submitLabel="Create task"
          defaultColumnId={creatingColumnId}
          columns={columns}
          members={members}
          onSubmit={handleCreate}
          onClose={() => setCreatingColumnId(null)}
        />
      )}

      {editing && (
        <TaskFormModal
          title="Edit task"
          submitLabel="Save changes"
          initial={editing}
          columns={columns}
          members={members}
          onSubmit={handleUpdate}
          onClose={() => setEditing(null)}
        />
      )}

      {selectedId && (
        <>
          {detailsLoading && (
            <p className="mt-4 text-sm text-slate-500" role="status">
              Loading task…
            </p>
          )}
          {!detailsLoading && detailsQuery.error && (
            <div className="mt-4 space-y-4">
              <Alert>{detailsQuery.error.message}</Alert>
              <Button type="button" onClick={() => setSelectedId(null)}>
                Close
              </Button>
            </div>
          )}
          {!detailsLoading && details && (
            <TaskDetailsModal
              details={details}
              workspaceId={workspaceId}
              projectId={project.id}
              columns={columns}
              members={members}
              role={role}
              canManage={canManageTask(role, user.id, details.task)}
              busy={actionBusy}
              actionError={actionError}
              onEdit={() => {
                setEditing(details.task);
                setSelectedId(null);
              }}
              onArchiveToggle={handleArchiveToggle}
              onMove={handleMove}
              onClose={() => setSelectedId(null)}
            />
          )}
        </>
      )}
    </section>
  );
}
