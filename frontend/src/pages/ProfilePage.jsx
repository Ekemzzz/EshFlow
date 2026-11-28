import { zodResolver } from '@hookform/resolvers/zod';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { Alert } from '../components/Alert';
import { Button } from '../components/Button';
import { FormField, inputClass } from '../components/FormField';
import { changePasswordSchema, profileSchema } from '../features/auth/auth-schemas';
import { changePassword } from '../features/auth/auth-service';
import { useAuth } from '../features/auth/use-auth';
import { applyServerErrors } from '../lib/form-errors';

const timezones =
  typeof Intl.supportedValuesOf === 'function' ? Intl.supportedValuesOf('timeZone') : ['UTC'];

function PasswordForm() {
  const [success, setSuccess] = useState(false);
  const {
    register,
    handleSubmit,
    setError,
    reset,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: zodResolver(changePasswordSchema),
    defaultValues: { currentPassword: '', newPassword: '', confirmPassword: '' },
  });

  async function onSubmit(data) {
    setSuccess(false);
    try {
      await changePassword({
        currentPassword: data.currentPassword,
        newPassword: data.newPassword,
      });
      reset();
      setSuccess(true);
    } catch (error) {
      applyServerErrors(error, setError);
    }
  }

  return (
    <section className="rounded-2xl border border-slate-800 bg-slate-900 p-6">
      <h2 className="text-xl font-semibold">Change password</h2>
      <p className="mt-2 text-sm text-slate-400">
        Changing your password signs out your other sessions.
      </p>
      <form onSubmit={handleSubmit(onSubmit)} className="mt-6 space-y-5" noValidate>
        {success && (
          <Alert tone="success">Password changed. Other sessions have been signed out.</Alert>
        )}
        {errors.root && <Alert>{errors.root.message}</Alert>}
        <FormField
          label="Current password"
          htmlFor="currentPassword"
          error={errors.currentPassword}
        >
          <input
            id="currentPassword"
            type="password"
            autoComplete="current-password"
            className={inputClass}
            {...register('currentPassword')}
          />
        </FormField>
        <FormField label="New password" htmlFor="newPassword" error={errors.newPassword}>
          <input
            id="newPassword"
            type="password"
            autoComplete="new-password"
            className={inputClass}
            {...register('newPassword')}
          />
        </FormField>
        <FormField
          label="Confirm new password"
          htmlFor="confirmPassword"
          error={errors.confirmPassword}
        >
          <input
            id="confirmPassword"
            type="password"
            autoComplete="new-password"
            className={inputClass}
            {...register('confirmPassword')}
          />
        </FormField>
        <Button type="submit" loading={isSubmitting}>
          Change password
        </Button>
      </form>
    </section>
  );
}

function NotificationPreferences() {
  const { user, updateNotificationPreferences } = useAuth();
  const [preferences, setPreferences] = useState({
    notifyOnAssignment: user.notifyOnAssignment ?? true,
    notifyOnComments: user.notifyOnComments ?? true,
    notifyOnMentions: user.notifyOnMentions ?? true,
    notifyOnDeadlines: user.notifyOnDeadlines ?? true,
    emailNotifications: user.emailNotifications ?? false,
  });
  const [busy, setBusy] = useState(false);
  const [success, setSuccess] = useState(false);
  const [error, setError] = useState('');

  const options = [
    ['notifyOnAssignment', 'Task assignments', 'When a task is assigned to you.'],
    ['notifyOnComments', 'Comments', 'When someone comments on a task you created or own.'],
    ['notifyOnMentions', 'Mentions', 'When someone mentions you in a comment.'],
    [
      'notifyOnDeadlines',
      'Deadline reminders',
      'When your assigned tasks are due within 24 hours.',
    ],
    [
      'emailNotifications',
      'Email copies',
      'Also send notifications by email when delivery is enabled.',
    ],
  ];

  async function handleSave() {
    setBusy(true);
    setSuccess(false);
    setError('');
    try {
      await updateNotificationPreferences(preferences);
      setSuccess(true);
    } catch (saveError) {
      setError(saveError.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="rounded-2xl border border-slate-800 bg-slate-900 p-6">
      <h2 className="text-xl font-semibold">Notifications</h2>
      <p className="mt-2 text-sm text-slate-400">Choose what lands in your notification center.</p>
      <div className="mt-6 space-y-4">
        {success && <Alert tone="success">Notification preferences saved.</Alert>}
        {error && <Alert>{error}</Alert>}
        {options.map(([field, label, description]) => (
          <label key={field} className="flex items-start gap-3 text-sm">
            <input
              type="checkbox"
              checked={preferences[field]}
              onChange={(event) =>
                setPreferences((current) => ({ ...current, [field]: event.target.checked }))
              }
              className="mt-1 h-4 w-4 accent-indigo-500"
            />
            <span>
              <span className="font-semibold text-slate-200">{label}</span>
              <span className="block text-slate-500">{description}</span>
            </span>
          </label>
        ))}
        <Button type="button" loading={busy} onClick={handleSave}>
          Save preferences
        </Button>
      </div>
    </section>
  );
}

export default function ProfilePage() {
  const { user, updateProfile } = useAuth();
  const [success, setSuccess] = useState(false);
  const options = timezones.includes(user.timezone) ? timezones : [user.timezone, ...timezones];
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: zodResolver(profileSchema),
    defaultValues: { fullName: user.fullName, timezone: user.timezone },
  });

  async function onSubmit(data) {
    setSuccess(false);
    try {
      await updateProfile(data);
      setSuccess(true);
    } catch (error) {
      applyServerErrors(error, setError);
    }
  }

  return (
    <main className="mx-auto max-w-3xl px-4 py-10 sm:px-6">
      <h1 className="text-3xl font-bold tracking-tight">Profile settings</h1>
      <p className="mt-2 text-slate-400">Manage your personal information and account security.</p>
      <div className="mt-8 space-y-6">
        <section className="rounded-2xl border border-slate-800 bg-slate-900 p-6">
          <h2 className="text-xl font-semibold">Personal information</h2>
          <form onSubmit={handleSubmit(onSubmit)} className="mt-6 space-y-5" noValidate>
            {success && <Alert tone="success">Profile updated.</Alert>}
            {errors.root && <Alert>{errors.root.message}</Alert>}
            <FormField label="Full name" htmlFor="fullName" error={errors.fullName}>
              <input
                id="fullName"
                autoComplete="name"
                className={inputClass}
                {...register('fullName')}
              />
            </FormField>
            <FormField label="Email" htmlFor="profileEmail">
              <input
                id="profileEmail"
                value={user.email}
                disabled
                className={`${inputClass} opacity-60`}
              />
            </FormField>
            <FormField label="Time zone" htmlFor="timezone" error={errors.timezone}>
              <select id="timezone" className={inputClass} {...register('timezone')}>
                {options.map((timezone) => (
                  <option key={timezone} value={timezone}>
                    {timezone}
                  </option>
                ))}
              </select>
            </FormField>
            <Button type="submit" loading={isSubmitting}>
              Save profile
            </Button>
          </form>
        </section>
        <NotificationPreferences />
        <PasswordForm />
      </div>
    </main>
  );
}
