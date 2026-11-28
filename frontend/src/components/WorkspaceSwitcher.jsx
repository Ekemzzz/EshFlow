import { useNavigate } from 'react-router-dom';
import { useWorkspaces } from '../features/workspaces/use-workspaces';

export function WorkspaceSwitcher() {
  const { workspaces, selectedWorkspace, selectWorkspace } = useWorkspaces();
  const navigate = useNavigate();

  function handleChange(event) {
    const value = event.target.value;
    if (value === '__new__') {
      navigate('/onboarding');
      return;
    }
    selectWorkspace(value);
  }

  return (
    <label className="flex min-w-0 items-center gap-2 text-sm text-slate-400">
      <span className="sr-only">Select workspace</span>
      <select
        value={selectedWorkspace?.id ?? ''}
        onChange={handleChange}
        className="w-full min-w-0 max-w-44 truncate rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm font-medium text-slate-100 outline-none focus:border-indigo-400"
        aria-label="Select workspace"
      >
        {workspaces.map((workspace) => (
          <option key={workspace.id} value={workspace.id}>
            {workspace.name}
          </option>
        ))}
        <option value="__new__">+ New workspace…</option>
      </select>
    </label>
  );
}
