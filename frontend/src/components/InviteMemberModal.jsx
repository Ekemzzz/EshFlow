import { zodResolver } from '@hookform/resolvers/zod';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { canAssignRole, roleLabels } from '../features/workspaces/permissions';
import * as workspaceService from '../features/workspaces/workspace-service';
import { applyServerErrors } from '../lib/form-errors';
import { Alert } from './Alert';
import { Button } from './Button';
import { DevelopmentAction } from './DevelopmentAction';
import { FormField, inputClass } from './FormField';
import { Modal } from './Modal';

const schema = z.object({
  email: z.string().trim().min(1, 'Email is required.').email('Enter a valid email.').max(255),
  role: z.enum(['admin', 'member', 'viewer']),
});

export function InviteMemberModal({ workspaceId, actorRole, onClose, onInvited }) {
  const [result, setResult] = useState(null);
  const roleOptions = ['admin', 'member', 'viewer'].filter((role) =>
    canAssignRole(actorRole, role),
  );
  const {
    register,
    handleSubmit,
    setError,
    reset,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: zodResolver(schema),
    defaultValues: { email: '', role: 'member' },
  });

  async function onSubmit(data) {
    try {
      const response = await workspaceService.createInvitation(workspaceId, data);
      setResult(response);
      reset({ email: '', role: 'member' });
      onInvited();
    } catch (error) {
      applyServerErrors(error, setError);
    }
  }

  return (
    <Modal title="Invite a member" onClose={onClose}>
      {result ? (
        <div className="space-y-5">
          <Alert tone="success">
            Invitation sent to {result.invitation.email} as {roleLabels[result.invitation.role]}.
            The link expires in 7 days.
          </Alert>
          <DevelopmentAction action={result.developmentAction} />
          <div className="flex justify-end gap-3">
            <Button
              type="button"
              onClick={() => setResult(null)}
              className="bg-slate-700 hover:bg-slate-600"
            >
              Invite another
            </Button>
            <Button type="button" onClick={onClose}>
              Done
            </Button>
          </div>
        </div>
      ) : (
        <form onSubmit={handleSubmit(onSubmit)} className="space-y-5" noValidate>
          {errors.root && <Alert>{errors.root.message}</Alert>}
          <FormField label="Email" htmlFor="invite-email" error={errors.email}>
            <input
              id="invite-email"
              type="email"
              autoComplete="off"
              className={inputClass}
              {...register('email')}
            />
          </FormField>
          <FormField label="Role" htmlFor="invite-role" error={errors.role}>
            <select id="invite-role" className={inputClass} {...register('role')}>
              {roleOptions.map((role) => (
                <option key={role} value={role}>
                  {roleLabels[role]}
                </option>
              ))}
            </select>
          </FormField>
          <p className="text-sm leading-6 text-slate-500">
            They can join with an existing account or create a new one — the invitation link works
            either way.
          </p>
          <div className="flex justify-end gap-3">
            <Button type="button" onClick={onClose} className="bg-slate-700 hover:bg-slate-600">
              Cancel
            </Button>
            <Button type="submit" loading={isSubmitting}>
              Send invitation
            </Button>
          </div>
        </form>
      )}
    </Modal>
  );
}
