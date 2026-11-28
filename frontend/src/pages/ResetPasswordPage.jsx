import { zodResolver } from '@hookform/resolvers/zod';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { Link, useSearchParams } from 'react-router-dom';
import { Alert } from '../components/Alert';
import { AuthLayout } from '../components/AuthLayout';
import { Button } from '../components/Button';
import { FormField, inputClass } from '../components/FormField';
import { resetSchema } from '../features/auth/auth-schemas';
import { resetPassword } from '../features/auth/auth-service';
import { applyServerErrors } from '../lib/form-errors';

export default function ResetPasswordPage() {
  const [searchParams] = useSearchParams();
  const token = searchParams.get('token');
  const [result, setResult] = useState(null);
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: zodResolver(resetSchema),
    defaultValues: { password: '', confirmPassword: '' },
  });

  async function onSubmit(data) {
    try {
      setResult(await resetPassword({ token, password: data.password }));
    } catch (error) {
      applyServerErrors(error, setError);
    }
  }

  return (
    <AuthLayout
      title="Choose a new password"
      description="Your new password will sign out all existing sessions."
    >
      {!token && (
        <Alert>
          This reset link is missing its token.{' '}
          <Link className="underline" to="/forgot-password">
            Request a new link
          </Link>
          .
        </Alert>
      )}
      {result && (
        <Alert tone="success">
          {result.message}{' '}
          <Link className="font-semibold underline" to="/login">
            Log in
          </Link>
          .
        </Alert>
      )}
      {token && !result && (
        <form onSubmit={handleSubmit(onSubmit)} className="space-y-5" noValidate>
          {errors.root && <Alert>{errors.root.message}</Alert>}
          <FormField label="New password" htmlFor="password" error={errors.password}>
            <input
              id="password"
              type="password"
              autoComplete="new-password"
              className={inputClass}
              {...register('password')}
            />
          </FormField>
          <FormField
            label="Confirm password"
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
          <Button type="submit" loading={isSubmitting} className="w-full">
            Reset password
          </Button>
        </form>
      )}
    </AuthLayout>
  );
}
