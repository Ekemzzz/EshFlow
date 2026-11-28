import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { useAuth } from './use-auth';

export function PublicRoute() {
  const { status } = useAuth();
  const location = useLocation();

  if (status === 'loading') {
    return (
      <main
        className="flex min-h-screen items-center justify-center bg-slate-950 text-slate-300"
        role="status"
      >
        Restoring your session…
      </main>
    );
  }

  if (status === 'authenticated') {
    return <Navigate to={location.state?.from?.pathname || '/'} replace />;
  }

  return <Outlet />;
}
