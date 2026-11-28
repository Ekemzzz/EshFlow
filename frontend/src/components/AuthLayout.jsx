import { Link } from 'react-router-dom';
import { frontendEnv } from '../config/env';

export function AuthLayout({ title, description, children, footer }) {
  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-950 px-4 py-12 text-slate-100">
      <section className="w-full max-w-md rounded-3xl border border-slate-800 bg-slate-900 p-7 shadow-2xl sm:p-9">
        <Link to="/login" className="text-lg font-bold tracking-tight text-indigo-400">
          {frontendEnv.appName}
        </Link>
        <h1 className="mt-7 text-3xl font-bold tracking-tight">{title}</h1>
        <p className="mt-2 leading-7 text-slate-400">{description}</p>
        <div className="mt-7">{children}</div>
        {footer && <div className="mt-6 text-center text-sm text-slate-400">{footer}</div>}
      </section>
    </main>
  );
}
