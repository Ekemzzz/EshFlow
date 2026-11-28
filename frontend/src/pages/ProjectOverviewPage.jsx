import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ActivityFeed } from '../components/ActivityFeed';
import { Alert } from '../components/Alert';
import { Button } from '../components/Button';
import { MilestonesSection } from '../components/MilestonesSection';
import { ProgressBar } from '../components/ProgressBar';
import { ProjectBoard } from '../components/ProjectBoard';
import { ProjectFormModal } from '../components/ProjectFormModal';
import { useAuth } from '../features/auth/use-auth';
import { canManageProject } from '../features/workspaces/permissions';
import { useWorkspaces } from '../features/workspaces/use-workspaces';
import * as workspaceService from '../features/workspaces/workspace-service';
import { formatDate, isOverdue, todayString } from '../lib/format-date';
import * as projectService from '../features/projects/project-service';

export default function ProjectOverviewPage() {
  const { projectId } = useParams();
  const { user } = useAuth();
  const { selectedWorkspace } = useWorkspaces();
  const queryClient = useQueryClient();
  const workspaceId = selectedWorkspace.id;
  const [editing, setEditing] = useState(false);
  const [actionBusy, setActionBusy] = useState(false);
  const [actionError, setActionError] = useState('');
  const [membersResult, setMembersResult] = useState({ key: null, members: [] });

  useEffect(() => {
    let cancelled = false;
    workspaceService
      .getWorkspace(workspaceId)
      .then((data) => {
        if (!cancelled) setMembersResult({ key: workspaceId, members: data.members });
      })
      .catch(() => {
        if (!cancelled) setMembersResult({ key: workspaceId, members: [] });
      });
    return () => {
      cancelled = true;
    };
  }, [workspaceId]);
  const members = membersResult.key === workspaceId ? membersResult.members : [];

  // Socket task/comment events invalidate this key, keeping progress and the
  // activity feed live without manual refreshes.
  const projectKey = ['project', workspaceId, projectId];
  const projectQuery = useQuery({
    queryKey: projectKey,
    queryFn: () => projectService.getProject(workspaceId, projectId),
  });

  const loading = projectQuery.isPending;
  const details = projectQuery.data;
  const project = details?.project;
  const canManage = project && canManageProject(selectedWorkspace.role, user.id, project);
  const today = todayString(user.timezone);
  const overdue = project && !project.archivedAt && isOverdue(project.dueDate, today);

  function refreshProject() {
    queryClient.invalidateQueries({ queryKey: projectKey });
  }

  async function handleUpdate(data) {
    await projectService.updateProject(workspaceId, projectId, data);
    setEditing(false);
    refreshProject();
  }

  async function handleArchiveToggle() {
    setActionBusy(true);
    setActionError('');
    try {
      if (project.archivedAt) {
        await projectService.restoreProject(workspaceId, projectId);
      } else {
        await projectService.archiveProject(workspaceId, projectId);
      }
      refreshProject();
    } catch (error) {
      setActionError(error.message);
    } finally {
      setActionBusy(false);
    }
  }

  return (
    <main className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
      <Link to="/projects" className="text-sm font-semibold text-indigo-400 hover:underline">
        ← All projects
      </Link>

      <div className="mt-4">
        {loading && (
          <p className="text-sm text-slate-500" role="status">
            Loading project…
          </p>
        )}
        {!loading && projectQuery.error && (
          <div className="space-y-4">
            <Alert>{projectQuery.error.message}</Alert>
            <Button type="button" onClick={() => projectQuery.refetch()}>
              Retry
            </Button>
          </div>
        )}
      </div>

      {!loading && project && (
        <>
          <div className="mt-4 flex flex-wrap items-start gap-4">
            <div className="mr-auto">
              <p className="break-words text-sm font-semibold uppercase tracking-[0.2em] text-indigo-400">
                {selectedWorkspace.name}
              </p>
              <h1 className="mt-2 break-words text-2xl font-bold tracking-tight sm:text-3xl">
                {project.name}
              </h1>
              {project.archivedAt && (
                <span className="mt-2 inline-block rounded-full border border-slate-700 px-2 py-0.5 text-xs font-semibold text-slate-400">
                  Archived
                </span>
              )}
            </div>
            {canManage && (
              <div className="flex flex-wrap gap-3">
                <Button
                  type="button"
                  onClick={() => setEditing(true)}
                  className="bg-slate-700 hover:bg-slate-600"
                >
                  Edit
                </Button>
                <Button type="button" loading={actionBusy} onClick={handleArchiveToggle}>
                  {project.archivedAt ? 'Restore' : 'Archive'}
                </Button>
              </div>
            )}
          </div>
          {actionError && (
            <div className="mt-4">
              <Alert>{actionError}</Alert>
            </div>
          )}
          {project.description && (
            <p className="mt-4 max-w-3xl leading-7 text-slate-400">{project.description}</p>
          )}

          <section className="mt-8 rounded-2xl border border-slate-800 bg-slate-900 p-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-lg font-semibold">Progress</h2>
              <span className="text-sm font-semibold text-slate-300">
                {project.progressPercent}%
              </span>
            </div>
            <div className="mt-4">
              <ProgressBar percent={project.progressPercent} />
            </div>
            <div className="mt-5 grid gap-4 text-sm sm:grid-cols-3">
              <div>
                <p className="text-slate-500">Tasks</p>
                <p className="mt-1 font-semibold text-slate-200">
                  {project.doneTasks} of {project.totalTasks} done
                </p>
              </div>
              <div>
                <p className="text-slate-500">Deadline</p>
                <p className={`mt-1 font-semibold ${overdue ? 'text-rose-400' : 'text-slate-200'}`}>
                  {project.dueDate ? formatDate(project.dueDate) : 'No deadline'}
                  {overdue && ' · Overdue'}
                </p>
              </div>
              <div>
                <p className="text-slate-500">Created by</p>
                <p className="mt-1 font-semibold text-slate-200">
                  {project.createdByName ?? 'Unknown'} · {formatDate(project.createdAt)}
                </p>
              </div>
            </div>
          </section>

          <ProjectBoard
            workspaceId={workspaceId}
            project={project}
            columns={details.columns}
            members={members}
            role={selectedWorkspace.role}
            onChanged={refreshProject}
          />

          <MilestonesSection
            workspaceId={workspaceId}
            projectId={projectId}
            canManage={Boolean(canManage)}
            today={today}
          />

          <section className="mt-8 rounded-2xl border border-slate-800 bg-slate-900 p-6">
            <h2 className="text-lg font-semibold">Project activity</h2>
            <ActivityFeed entries={details.activity} />
          </section>
        </>
      )}

      {editing && project && (
        <ProjectFormModal
          title="Edit project"
          submitLabel="Save changes"
          initial={project}
          onSubmit={handleUpdate}
          onClose={() => setEditing(false)}
        />
      )}
    </main>
  );
}
