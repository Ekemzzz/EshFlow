import { useEffect, useState } from 'react';
import { Alert } from '../components/Alert';
import { Button } from '../components/Button';
import { DevelopmentAction } from '../components/DevelopmentAction';
import { InviteMemberModal } from '../components/InviteMemberModal';
import { inputClass } from '../components/FormField';
import { useAuth } from '../features/auth/use-auth';
import {
  canAssignRole,
  canManageMember,
  canManageTeam,
  roleLabels,
} from '../features/workspaces/permissions';
import { useWorkspaces } from '../features/workspaces/use-workspaces';
import * as workspaceService from '../features/workspaces/workspace-service';
import { formatDate } from '../lib/format-date';
import { priorityLabels } from '../lib/task-meta';

const emptyExpanded = { userId: null, tasks: [], error: '', loading: false };

export default function TeamPage() {
  const { user } = useAuth();
  const { selectedWorkspace } = useWorkspaces();
  const [nonce, setNonce] = useState(0);
  const [result, setResult] = useState({ key: null, data: null, error: '' });
  const [actionError, setActionError] = useState('');
  const [busyId, setBusyId] = useState(null);
  const [inviteOpen, setInviteOpen] = useState(false);
  const [resendAction, setResendAction] = useState(null);
  const [expanded, setExpanded] = useState(emptyExpanded);

  const workspaceId = selectedWorkspace?.id;
  const role = selectedWorkspace?.role;
  const canManage = canManageTeam(role);
  const key = workspaceId ? `${workspaceId}|${nonce}` : null;

  useEffect(() => {
    if (!key) return undefined;
    let cancelled = false;
    Promise.all([
      workspaceService.getWorkspace(workspaceId),
      canManage
        ? workspaceService.listInvitations(workspaceId)
        : Promise.resolve({ invitations: [] }),
    ])
      .then(([workspaceData, invitationData]) => {
        if (!cancelled) {
          setResult({
            key,
            data: { ...workspaceData, invitations: invitationData.invitations },
            error: '',
          });
        }
      })
      .catch((error) => {
        if (!cancelled) setResult({ key, data: null, error: error.message });
      });
    return () => {
      cancelled = true;
    };
  }, [key, workspaceId, canManage]);

  if (!selectedWorkspace) return null;

  const loading = result.key !== key;
  const members = result.data?.members ?? [];
  const invitations = result.data?.invitations ?? [];

  async function runAction(id, action) {
    setBusyId(id);
    setActionError('');
    try {
      await action();
      setNonce((value) => value + 1);
    } catch (error) {
      setActionError(error.message);
    } finally {
      setBusyId(null);
    }
  }

  function handleRoleChange(member, nextRole) {
    runAction(member.userId, () =>
      workspaceService.changeMemberRole(workspaceId, member.userId, nextRole),
    );
  }

  function handleRemove(member) {
    if (
      !window.confirm(
        `Remove ${member.fullName} from this workspace? Their tasks will become unassigned.`,
      )
    ) {
      return;
    }
    runAction(member.userId, () => workspaceService.removeMember(workspaceId, member.userId));
  }

  function handleResend(invitation) {
    runAction(invitation.id, async () => {
      const response = await workspaceService.resendInvitation(workspaceId, invitation.id);
      setResendAction(response.developmentAction ?? null);
    });
  }

  function handleCancel(invitation) {
    if (!window.confirm(`Cancel the invitation for ${invitation.email}?`)) return;
    runAction(invitation.id, () => workspaceService.cancelInvitation(workspaceId, invitation.id));
  }

  function toggleTasks(member) {
    if (expanded.userId === member.userId) {
      setExpanded(emptyExpanded);
      return;
    }
    setExpanded({ userId: member.userId, tasks: [], error: '', loading: true });
    workspaceService
      .getMemberTasks(workspaceId, member.userId)
      .then((data) =>
        setExpanded((current) =>
          current.userId === member.userId
            ? { userId: member.userId, tasks: data.tasks, error: '', loading: false }
            : current,
        ),
      )
      .catch((error) =>
        setExpanded((current) =>
          current.userId === member.userId
            ? { userId: member.userId, tasks: [], error: error.message, loading: false }
            : current,
        ),
      );
  }

  return (
    <main className="mx-auto max-w-4xl px-4 py-10 sm:px-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-sm font-semibold uppercase tracking-[0.2em] text-indigo-400">Team</p>
          <h1 className="mt-3 break-words text-2xl font-bold tracking-tight sm:text-3xl">
            {selectedWorkspace.name}
          </h1>
          <p className="mt-2 text-sm text-slate-500">
            Your role: {roleLabels[role]} · {members.length}{' '}
            {members.length === 1 ? 'member' : 'members'}
          </p>
        </div>
        {canManage && (
          <Button type="button" onClick={() => setInviteOpen(true)}>
            Invite member
          </Button>
        )}
      </div>

      {actionError && (
        <div className="mt-6">
          <Alert>{actionError}</Alert>
        </div>
      )}
      {result.error && (
        <div className="mt-6">
          <Alert>{result.error}</Alert>
        </div>
      )}

      <section className="mt-8 rounded-2xl border border-slate-800 bg-slate-900 p-6">
        <h2 className="text-lg font-semibold">Members</h2>
        {loading && (
          <p className="mt-4 text-sm text-slate-500" role="status">
            Loading team…
          </p>
        )}
        <ul className="mt-4 divide-y divide-slate-800">
          {members.map((member) => {
            const manageable = canManageMember(role, user.id, member);
            return (
              <li key={member.id} className="py-4">
                <div className="flex flex-wrap items-center gap-3">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium text-slate-100">
                      {member.fullName}
                      {member.userId === user.id && <span className="text-slate-500"> (you)</span>}
                    </p>
                    <p className="truncate text-sm text-slate-500">{member.email}</p>
                    <p className="mt-1 text-xs text-slate-500">
                      {member.activeTaskCount} active{' '}
                      {member.activeTaskCount === 1 ? 'task' : 'tasks'} · {member.doneTaskCount}{' '}
                      done
                    </p>
                  </div>
                  {manageable ? (
                    <select
                      value={member.role}
                      onChange={(event) => handleRoleChange(member, event.target.value)}
                      disabled={busyId === member.userId}
                      aria-label={`Role for ${member.fullName}`}
                      className={`${inputClass} mt-0 w-auto py-2`}
                    >
                      {['admin', 'member', 'viewer']
                        .filter((option) => canAssignRole(role, option))
                        .map((option) => (
                          <option key={option} value={option}>
                            {roleLabels[option]}
                          </option>
                        ))}
                    </select>
                  ) : (
                    <span className="rounded-full border border-slate-700 px-3 py-1 text-xs font-semibold text-slate-300">
                      {roleLabels[member.role]}
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={() => toggleTasks(member)}
                    className="rounded-lg border border-slate-700 px-3 py-2 text-xs font-semibold text-slate-300 hover:border-slate-500 hover:text-white"
                  >
                    {expanded.userId === member.userId ? 'Hide tasks' : 'View tasks'}
                  </button>
                  {manageable && (
                    <button
                      type="button"
                      onClick={() => handleRemove(member)}
                      disabled={busyId === member.userId}
                      className="rounded-lg border border-rose-500/40 px-3 py-2 text-xs font-semibold text-rose-300 hover:border-rose-400 hover:text-rose-200 disabled:opacity-60"
                    >
                      Remove
                    </button>
                  )}
                </div>
                {expanded.userId === member.userId && (
                  <div className="mt-3 rounded-xl border border-slate-800 bg-slate-950/50 p-4">
                    {expanded.loading && (
                      <p className="text-sm text-slate-500" role="status">
                        Loading tasks…
                      </p>
                    )}
                    {expanded.error && <Alert>{expanded.error}</Alert>}
                    {!expanded.loading && !expanded.error && expanded.tasks.length === 0 && (
                      <p className="text-sm text-slate-500">No assigned tasks right now.</p>
                    )}
                    <ul className="space-y-2">
                      {expanded.tasks.map((task) => (
                        <li key={task.id} className="text-sm leading-6">
                          <p className="text-slate-200">
                            {task.title}
                            {task.isDone && (
                              <span className="ml-2 text-xs font-semibold text-emerald-300">
                                Done
                              </span>
                            )}
                          </p>
                          <p className="text-xs text-slate-500">
                            {task.projectName} · {task.columnName} · {priorityLabels[task.priority]}
                            {task.dueDate && ` · due ${formatDate(task.dueDate)}`}
                          </p>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      </section>

      {canManage && (
        <section className="mt-6 rounded-2xl border border-slate-800 bg-slate-900 p-6">
          <h2 className="text-lg font-semibold">Pending invitations</h2>
          {resendAction && (
            <div className="mt-4">
              <DevelopmentAction action={resendAction} />
            </div>
          )}
          {!loading && invitations.length === 0 && (
            <p className="mt-4 text-sm text-slate-500">
              No pending invitations. Invite someone to grow the team.
            </p>
          )}
          <ul className="mt-4 divide-y divide-slate-800">
            {invitations.map((invitation) => (
              <li key={invitation.id} className="flex flex-wrap items-center gap-3 py-3">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium text-slate-100">{invitation.email}</p>
                  <p className="text-xs text-slate-500">
                    Invited by {invitation.invitedByName ?? 'Unknown'} · expires{' '}
                    {formatDate(invitation.expiresAt)}
                  </p>
                </div>
                <span className="rounded-full border border-slate-700 px-3 py-1 text-xs font-semibold text-slate-300">
                  {roleLabels[invitation.role]}
                </span>
                {invitation.status === 'expired' && (
                  <span className="rounded-full border border-amber-500/40 bg-amber-500/10 px-3 py-1 text-xs font-semibold text-amber-300">
                    Expired
                  </span>
                )}
                <button
                  type="button"
                  onClick={() => handleResend(invitation)}
                  disabled={busyId === invitation.id}
                  className="rounded-lg border border-slate-700 px-3 py-2 text-xs font-semibold text-slate-300 hover:border-slate-500 hover:text-white disabled:opacity-60"
                >
                  Resend
                </button>
                <button
                  type="button"
                  onClick={() => handleCancel(invitation)}
                  disabled={busyId === invitation.id}
                  className="rounded-lg border border-rose-500/40 px-3 py-2 text-xs font-semibold text-rose-300 hover:border-rose-400 hover:text-rose-200 disabled:opacity-60"
                >
                  Cancel
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      {inviteOpen && (
        <InviteMemberModal
          workspaceId={workspaceId}
          actorRole={role}
          onClose={() => setInviteOpen(false)}
          onInvited={() => setNonce((value) => value + 1)}
        />
      )}
    </main>
  );
}
