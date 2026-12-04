import { useState } from 'react';
import { NavLink, useNavigate } from 'react-router-dom';
import { useAuth } from '../features/auth/use-auth';
import { canManageWorkspace } from '../features/workspaces/permissions';
import { useWorkspaces } from '../features/workspaces/use-workspaces';
import { frontendEnv } from '../config/env';
import { NotificationCenter } from './NotificationCenter';
import { WorkspaceSwitcher } from './WorkspaceSwitcher';

const desktopLinkClass = ({ isActive }) =>
  `rounded-lg px-3 py-2 text-sm font-medium ${isActive ? 'bg-indigo-500/15 text-indigo-300' : 'text-slate-400 hover:text-slate-100'}`;

const mobileLinkClass = ({ isActive }) =>
  `block rounded-lg px-3 py-2.5 text-sm font-medium ${
    isActive
      ? 'bg-indigo-500/15 text-indigo-300'
      : 'text-slate-400 hover:bg-slate-800/60 hover:text-slate-100'
  }`;

const iconProps = {
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 2,
  className: 'h-5 w-5',
  'aria-hidden': true,
};

export function AppHeader({ assistantEnabled = false, assistantOpen = false, onToggleAssistant }) {
  const { user, logout } = useAuth();
  const { selectedWorkspace } = useWorkspaces();
  const navigate = useNavigate();
  const [logoutFailed, setLogoutFailed] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const showWorkspaceSettings = canManageWorkspace(selectedWorkspace?.role);

  const links = [
    { to: '/', label: 'Dashboard', end: true },
    { to: '/calendar', label: 'Calendar' },
    { to: '/reports', label: 'Reports' },
    { to: '/projects', label: 'Projects' },
    { to: '/team', label: 'Team' },
    ...(showWorkspaceSettings ? [{ to: '/workspace-settings', label: 'Workspace settings' }] : []),
    { to: '/profile', label: 'Profile' },
  ];

  async function handleLogout() {
    setLogoutFailed(false);
    try {
      await logout();
      navigate('/login', { replace: true });
    } catch {
      setLogoutFailed(true);
    }
  }

  return (
    <header className="border-b border-slate-800 bg-slate-900/80">
      <div className="mx-auto flex max-w-6xl items-center gap-3 px-4 py-4 sm:px-6">
        <NavLink to="/" className="shrink-0 text-lg font-bold text-indigo-400">
          {frontendEnv.appName}
        </NavLink>
        <div className="min-w-0 max-w-44 flex-1">
          <WorkspaceSwitcher />
        </div>
        <nav className="mr-auto hidden items-center gap-1 lg:flex" aria-label="Main navigation">
          {links.map((link) => (
            <NavLink key={link.to} to={link.to} end={link.end} className={desktopLinkClass}>
              {link.label}
            </NavLink>
          ))}
        </nav>
        <div className="flex shrink-0 items-center gap-2">
          <button
            type="button"
            onClick={onToggleAssistant}
            disabled={!assistantEnabled}
            aria-expanded={assistantEnabled ? assistantOpen : undefined}
            aria-label={assistantEnabled ? 'Toggle assistant' : 'Assistant unavailable'}
            title={
              assistantEnabled ? 'Assistant' : 'The assistant is not configured on this server'
            }
            className={`rounded-lg border p-2 transition ${
              assistantOpen
                ? 'border-indigo-400 bg-indigo-500/15 text-indigo-200'
                : 'border-slate-700 text-slate-300 hover:border-slate-500 hover:text-white'
            } disabled:cursor-not-allowed disabled:border-slate-800 disabled:text-slate-600`}
          >
            <svg {...iconProps}>
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                d="M11 4.5l1.5 4 4 1.5-4 1.5-1.5 4-1.5-4-4-1.5 4-1.5 1.5-4zM18 15l.7 1.8 1.8.7-1.8.7-.7 1.8-.7-1.8-1.8-.7 1.8-.7.7-1.8z"
              />
            </svg>
          </button>
          <NotificationCenter />
          <span className="hidden text-sm text-slate-500 lg:inline">{user.fullName}</span>
          <button
            type="button"
            onClick={handleLogout}
            className="hidden rounded-lg border border-slate-700 px-3 py-2 text-sm text-slate-300 hover:border-slate-500 hover:text-white lg:inline-flex"
          >
            Log out
          </button>
          <button
            type="button"
            onClick={() => setMenuOpen((value) => !value)}
            aria-expanded={menuOpen}
            aria-label={menuOpen ? 'Close menu' : 'Open menu'}
            className="rounded-lg border border-slate-700 p-2 text-slate-300 hover:border-slate-500 hover:text-white lg:hidden"
          >
            {menuOpen ? (
              <svg {...iconProps}>
                <path strokeLinecap="round" d="M6 6l12 12M18 6 6 18" />
              </svg>
            ) : (
              <svg {...iconProps}>
                <path strokeLinecap="round" d="M4 7h16M4 12h16M4 17h16" />
              </svg>
            )}
          </button>
        </div>
      </div>

      {menuOpen && (
        <nav
          className="border-t border-slate-800 bg-slate-900 px-4 py-3 lg:hidden"
          aria-label="Mobile navigation"
        >
          <ul className="grid gap-1">
            {links.map((link) => (
              <li key={link.to}>
                <NavLink
                  to={link.to}
                  end={link.end}
                  className={mobileLinkClass}
                  onClick={() => setMenuOpen(false)}
                >
                  {link.label}
                </NavLink>
              </li>
            ))}
          </ul>
          <div className="mt-3 flex items-center gap-3 border-t border-slate-800 pt-3">
            <span className="min-w-0 flex-1 truncate text-sm text-slate-400">{user.fullName}</span>
            <button
              type="button"
              onClick={handleLogout}
              className="shrink-0 rounded-lg border border-slate-700 px-3 py-2 text-sm text-slate-300 hover:border-slate-500 hover:text-white"
            >
              Log out
            </button>
          </div>
        </nav>
      )}

      {logoutFailed && (
        <p
          className="mx-auto max-w-6xl px-4 pb-3 text-right text-sm text-rose-400 sm:px-6"
          role="alert"
        >
          Logout failed. Please try again.
        </p>
      )}
    </header>
  );
}
