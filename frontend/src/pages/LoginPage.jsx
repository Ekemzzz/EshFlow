import { zodResolver } from '@hookform/resolvers/zod';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { Alert } from '../components/Alert';
import { AuthLayout } from '../components/AuthLayout';
import { Button } from '../components/Button';
import { FormField, inputClass } from '../components/FormField';
import { loginSchema } from '../features/auth/auth-schemas';
import { useAuth } from '../features/auth/use-auth';
import { applyServerErrors } from '../lib/form-errors';

export default function LoginPage() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [unverifiedEmail, setUnverifiedEmail] = useState(null);
  const {
    register,
    handleSubmit,
    setError,
    clearErrors,
    formState: { errors, isSubmitting },
  } = useForm({ resolver: zodResolver(loginSchema), defaultValues: { email: '', password: '' } });

  async function onSubmit(data) {
    clearErrors('root');
    setUnverifiedEmail(null);
    try {
      await login(data);
      navigate(location.state?.from?.pathname || '/', { replace: true });
    } catch (error) {
      applyServerErrors(error, setError);
      if (error.code === 'EMAIL_NOT_VERIFIED') setUnverifiedEmail(data.email);
    }
  }

  return (
    <AuthLayout
      title="Welcome back"
      description="Log in to continue managing your team's work."
      footer={
        <>
          New to Eshflow?{' '}
          <Link className="text-indigo-400 hover:underline" to="/register">
            Create an account
          </Link>
        </>
      }
    >
      <form onSubmit={handleSubmit(onSubmit)} className="space-y-5" noValidate>
        {errors.root && <Alert>{errors.root.message}</Alert>}
        {unverifiedEmail && (
          <Alert tone="info">
            <Link
              className="font-semibold underline"
              to={`/verify-email?email=${encodeURIComponent(unverifiedEmail)}`}
            >
              Verify your email or request a new link
            </Link>
          </Alert>
        )}
        <FormField label="Email" htmlFor="email" error={errors.email}>
          <input
            id="email"
            type="email"
            autoComplete="email"
            className={inputClass}
            {...register('email')}
          />
        </FormField>
        <FormField label="Password" htmlFor="password" error={errors.password}>
          <input
            id="password"
            type="password"
            autoComplete="current-password"
            className={inputClass}
            {...register('password')}
          />
        </FormField>
        <div className="text-right text-sm">
          <Link to="/forgot-password" className="text-indigo-400 hover:underline">
            Forgot password?
          </Link>
        </div>
        <Button type="submit" loading={isSubmitting} className="w-full">
          Log in
        </Button>
      </form>
    </AuthLayout>
  );
}
