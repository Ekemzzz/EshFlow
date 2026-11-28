import { zodResolver } from '@hookform/resolvers/zod';
import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { Alert } from '../components/Alert';
import { Button } from '../components/Button';
import { FormField, inputClass } from '../components/FormField';
import { useAuth } from '../features/auth/use-auth';
import {
  canManageWorkspace,
  canTransferOwnership,
  roleLabels,
} from '../features/workspaces/permissions';
import { useWorkspaces } from '../features/workspaces/use-workspaces';
import * as workspaceService from '../features/workspaces/workspace-service';
import { applyServerErrors } from '../lib/form-errors';

const schema = z.object({
  name: z.string().trim().min(2, 'Name must contain at least 2 characters.').max(100),
  slug: z
    .string()
    .trim()
    .toLowerCase()
    .min(2)
    .max(100)
    .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'Use lowercase letters, numbers, and hyphens.'),
});

function SettingsForm({ workspace, onSaved }) {
  const [saved, setSaved] = useState(false);
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: zodResolver(schema),
    defaultValues: { name: workspace.name, slug: workspace.slug },
  });

  async function onSubmit(data) {
    setSaved(false);
    try {
      await onSaved(data);
      setSaved(true);
    } catch (error) {
      applyServerErrors(error, setError);
    }
  }

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="space-y-5" noValidate>
      {errors.root && <Alert>{errors.root.message}</Alert>}
      {saved && <Alert tone="success">Workspace settings saved.</Alert>}
      <FormField label="Workspace name" htmlFor="workspace-name" error={errors.name}>
        <input id="workspace-name" type="text" className={inputClass} {...register('name')} />
      </FormField>
      <FormField label="Slug" htmlFor="workspace-slug" error={errors.slug}>
        <input id="workspace-slug" type="text" className={inputClass} {...register('slug')} />
      </FormField>
      <Button type="submit" loading={isSubmitting}>
        Save changes
      </Button>
    </form>
  );
}

export default function WorkspaceSettingsPage() {
  const { user } = useAuth();
  const { selectedWorkspace, updateWorkspace, reload } = useWorkspaces();
  const [details, setDetails] = useState(null);
  const [loadError, setLoadError] = useState('');
  const [transferTarget, setTransferTarget] = useState('');
  const [transferError, setTransferError] = useState('');
  const [transferring, setTransferring] = useState(false);

  const workspaceId = selectedWorkspace?.id;
  useEffect(() => {
    if (!workspaceId) return undefined;
    let cancelled = false;
    workspaceService
      .getWorkspace(workspaceId)
      .then((data) => {
        if (!cancelled) setDetails(data);
      })
      .catch((error) => {
        if (!cancelled) setLoadError(error.message);
      });
    return () => {
      cancelled = true;
    };
  }, [workspaceId]);

  if (!selectedWorkspace) return null;

  const canManage = canManageWorkspace(selectedWorkspace.role);
  const canTransfer = canTransferOwnership(selectedWorkspace.role);
  const members = details?.members ?? [];
  const transferCandidates = members.filter((member) => member.userId !== user.id);

  async function handleTransfer() {
    if (!transferTarget) return;
    const candidate = transferCandidates.find((member) => member.userId === transferTarget);
    if (
      !window.confirm(`Transfer ownership to ${candidate?.fullName}? You will become an admin.`)
    ) {
      return;
    }
    setTransferring(true);
    setTransferError('');
    try {
      await workspaceService.transferOwnership(selectedWorkspace.id, transferTarget);
      const data = await workspaceService.getWorkspace(selectedWorkspace.id);
      setDetails(data);
      setTransferTarget('');
      await reload();
    } catch (error) {
      setTransferError(error.message);
    } finally {
      setTransferring(false);
    }
  }

  return (
    <main className="mx-auto max-w-3xl px-4 py-10 sm:px-6">
      <p className="text-sm font-semibold uppercase tracking-[0.2em] text-indigo-400">
        Workspace settings
      </p>
      <h1 className="mt-3 break-words text-2xl font-bold tracking-tight sm:text-3xl">
        {selectedWorkspace.name}
      </h1>
      <p className="mt-2 text-sm text-slate-500">Your role: {roleLabels[selectedWorkspace.role]}</p>

      <section className="mt-8 rounded-2xl border border-slate-800 bg-slate-900 p-6">
        <h2 className="text-lg font-semibold">General</h2>
        <div className="mt-5">
          {canManage ? (
            <SettingsForm
              key={selectedWorkspace.id}
              workspace={selectedWorkspace}
              onSaved={updateWorkspace}
            />
          ) : (
            <Alert tone="info">
              Only owners and admins can change workspace settings. Ask a workspace owner if
              something needs updating.
            </Alert>
          )}
        </div>
      </section>

      <section className="mt-6 rounded-2xl border border-slate-800 bg-slate-900 p-6">
        <h2 className="text-lg font-semibold">Members</h2>
        {loadError && (
          <div className="mt-4">
            <Alert>{loadError}</Alert>
          </div>
        )}
        {!loadError && members.length === 0 && (
          <p className="mt-4 text-sm text-slate-500" role="status">
            Loading members…
          </p>
        )}
        <ul className="mt-4 divide-y divide-slate-800">
          {members.map((member) => (
            <li key={member.id} className="flex flex-wrap items-center gap-3 py-3">
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium text-slate-100">
                  {member.fullName}
                  {member.userId === user.id && <span className="text-slate-500"> (you)</span>}
                </p>
                <p className="truncate text-sm text-slate-500">{member.email}</p>
              </div>
              <span className="rounded-full border border-slate-700 px-3 py-1 text-xs font-semibold text-slate-300">
                {roleLabels[member.role]}
              </span>
            </li>
          ))}
        </ul>
      </section>

      {canTransfer && (
        <section className="mt-6 rounded-2xl border border-slate-800 bg-slate-900 p-6">
          <h2 className="text-lg font-semibold">Transfer ownership</h2>
          <p className="mt-2 text-sm leading-6 text-slate-400">
            Ownership can only be handed to an existing member. You will become an admin afterwards.
            Invite new people from the Team page.
          </p>
          {transferError && (
            <div className="mt-4">
              <Alert>{transferError}</Alert>
            </div>
          )}
          {transferCandidates.length === 0 ? (
            <p className="mt-4 text-sm text-slate-500">
              There are no other members to transfer ownership to yet.
            </p>
          ) : (
            <div className="mt-4 flex flex-wrap items-center gap-3">
              <select
                value={transferTarget}
                onChange={(event) => setTransferTarget(event.target.value)}
                className="rounded-xl border border-slate-700 bg-slate-950 px-4 py-3 text-sm text-slate-100 outline-none focus:border-indigo-400"
                aria-label="Choose the new owner"
              >
                <option value="">Choose a member…</option>
                {transferCandidates.map((member) => (
                  <option key={member.userId} value={member.userId}>
                    {member.fullName} ({member.email})
                  </option>
                ))}
              </select>
              <Button
                type="button"
                onClick={handleTransfer}
                loading={transferring}
                disabled={!transferTarget}
              >
                Transfer ownership
              </Button>
            </div>
          )}
        </section>
      )}
    </main>
  );
}
