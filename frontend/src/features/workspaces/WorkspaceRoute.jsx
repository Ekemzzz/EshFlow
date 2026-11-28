import { Navigate, Outlet } from 'react-router-dom';
import { Alert } from '../../components/Alert';
import { Button } from '../../components/Button';
import { useWorkspaces } from './use-workspaces';

export function WorkspaceRoute() {
  const { status, workspaces, reload } = useWorkspaces();

  if (status === 'loading' || status === 'idle') {
    return (
      <main
        className="flex min-h-screen items-center justify-center bg-slate-950 text-slate-300"
        role="status"
      >
        Loading your workspaces…
      </main>
    );
  }

  if (status === 'error') {
    return (
      <main className="flex min-h-screen items-center justify-center bg-slate-950 px-4">
        <div className="w-full max-w-md space-y-4">
          <Alert>Workspaces could not be loaded. Check your connection and try again.</Alert>
          <Button type="button" onClick={() => reload().catch(() => {})} className="w-full">
            Retry
          </Button>
        </div>
      </main>
    );
  }

  if (workspaces.length === 0) {
    return <Navigate to="/onboarding" replace />;
  }

  return <Outlet />;
}
