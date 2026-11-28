import { useEffect, useState } from 'react';
import { Alert } from '../components/Alert';
import { Button } from '../components/Button';
import { ProjectCard } from '../components/ProjectCard';
import { ProjectFormModal } from '../components/ProjectFormModal';
import { canCreateProject } from '../features/workspaces/permissions';
import { useWorkspaces } from '../features/workspaces/use-workspaces';
import { inputClass } from '../components/FormField';
import * as projectService from '../features/projects/project-service';

const filters = [
  { value: 'active', label: 'Active' },
  { value: 'archived', label: 'Archived' },
];

export default function ProjectsPage() {
  const { selectedWorkspace } = useWorkspaces();
  const workspaceId = selectedWorkspace.id;
  const [status, setStatus] = useState('active');
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [nonce, setNonce] = useState(0);
  const [creating, setCreating] = useState(false);
  const [result, setResult] = useState({ key: null, projects: [], error: '' });

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedSearch(search), 300);
    return () => clearTimeout(timer);
  }, [search]);

  const key = `${workspaceId}|${status}|${debouncedSearch}|${nonce}`;
  useEffect(() => {
    let cancelled = false;
    projectService
      .listProjects(workspaceId, { status, search: debouncedSearch })
      .then((data) => {
        if (!cancelled) setResult({ key, projects: data.projects, error: '' });
      })
      .catch((error) => {
        if (!cancelled) setResult({ key, projects: [], error: error.message });
      });
    return () => {
      cancelled = true;
    };
  }, [key, workspaceId, status, debouncedSearch]);

  const loading = result.key !== key;
  const canCreate = canCreateProject(selectedWorkspace.role);

  async function handleCreate(data) {
    await projectService.createProject(workspaceId, data);
    setCreating(false);
    setNonce((value) => value + 1);
  }

  return (
    <main className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
      <div className="flex flex-wrap items-center gap-4">
        <div className="mr-auto">
          <p className="break-words text-sm font-semibold uppercase tracking-[0.2em] text-indigo-400">
            {selectedWorkspace.name}
          </p>
          <h1 className="mt-2 text-3xl font-bold tracking-tight">Projects</h1>
        </div>
        {canCreate && (
          <Button type="button" onClick={() => setCreating(true)}>
            New project
          </Button>
        )}
      </div>

      <div className="mt-6 flex flex-wrap items-center gap-3">
        <div className="flex rounded-xl border border-slate-800 bg-slate-900 p-1">
          {filters.map((filter) => (
            <button
              key={filter.value}
              type="button"
              onClick={() => setStatus(filter.value)}
              className={`rounded-lg px-4 py-2 text-sm font-medium ${
                status === filter.value
                  ? 'bg-indigo-500/15 text-indigo-300'
                  : 'text-slate-400 hover:text-slate-100'
              }`}
            >
              {filter.label}
            </button>
          ))}
        </div>
        <input
          type="search"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          placeholder="Search projects…"
          aria-label="Search projects"
          className={`${inputClass} mt-0 max-w-xs py-2`}
        />
      </div>

      <div className="mt-8">
        {loading && (
          <p className="text-sm text-slate-500" role="status">
            Loading projects…
          </p>
        )}
        {!loading && result.error && (
          <div className="space-y-4">
            <Alert>{result.error}</Alert>
            <Button type="button" onClick={() => setNonce((value) => value + 1)}>
              Retry
            </Button>
          </div>
        )}
        {!loading && !result.error && result.projects.length === 0 && (
          <div className="rounded-2xl border border-dashed border-slate-800 bg-slate-900/50 p-10 text-center">
            <h2 className="text-lg font-semibold text-slate-200">
              {status === 'archived' ? 'No archived projects' : 'No projects yet'}
            </h2>
            <p className="mt-2 text-sm leading-6 text-slate-500">
              {status === 'archived'
                ? 'Projects you archive will appear here.'
                : debouncedSearch
                  ? 'No projects match your search.'
                  : 'Create your first project to start organizing work in this workspace.'}
            </p>
            {status === 'active' && !debouncedSearch && canCreate && (
              <Button type="button" onClick={() => setCreating(true)} className="mt-5">
                Create a project
              </Button>
            )}
          </div>
        )}
        {!loading && !result.error && result.projects.length > 0 && (
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {result.projects.map((project) => (
              <ProjectCard key={project.id} project={project} />
            ))}
          </div>
        )}
      </div>

      {creating && (
        <ProjectFormModal
          title="New project"
          submitLabel="Create project"
          onSubmit={handleCreate}
          onClose={() => setCreating(false)}
        />
      )}
    </main>
  );
}
