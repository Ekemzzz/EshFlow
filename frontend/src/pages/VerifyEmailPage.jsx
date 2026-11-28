import { zodResolver } from '@hookform/resolvers/zod';
import { useEffect, useRef, useState } from 'react';
import { useForm } from 'react-hook-form';
import { Link, useLocation, useSearchParams } from 'react-router-dom';
import { z } from 'zod';
import { Alert } from '../components/Alert';
import { AuthLayout } from '../components/AuthLayout';
import { Button } from '../components/Button';
import { DevelopmentAction } from '../components/DevelopmentAction';
import { FormField, inputClass } from '../components/FormField';
import { emailSchema } from '../features/auth/auth-schemas';
import { resendVerification, verifyEmail } from '../features/auth/auth-service';
import { applyServerErrors } from '../lib/form-errors';

const schema = z.object({ email: emailSchema });

export default function VerifyEmailPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const location = useLocation();
  const token = searchParams.get('token');
  const initialEmail = searchParams.get('email') || '';
  const attempted = useRef(false);
  const [result, setResult] = useState({
    status: token ? 'verifying' : 'idle',
    message: location.state?.message || 'Enter your email to request a verification link.',
    developmentAction: location.state?.developmentAction,
  });
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm({ resolver: zodResolver(schema), defaultValues: { email: initialEmail } });

  useEffect(() => {
    if (!token || attempted.current) return;
    attempted.current = true;
    verifyEmail(token)
      .then((response) => {
        setResult({ status: 'success', message: response.message });
        setSearchParams({}, { replace: true });
      })
      .catch((error) => setResult({ status: 'error', message: error.message }));
  }, [token, setSearchParams]);

  async function onSubmit(data) {
    try {
      const response = await resendVerification(data.email);
      setResult({ status: 'idle', ...response });
    } catch (error) {
      applyServerErrors(error, setError);
    }
  }

  return (
    <AuthLayout
      title="Verify your email"
      description="Verification activates your account and keeps your workspace secure."
      footer={
        <Link className="text-indigo-400 hover:underline" to="/login">
          Back to login
        </Link>
      }
    >
      <div className="space-y-5">
        <Alert
          tone={
            result.status === 'success' ? 'success' : result.status === 'error' ? 'error' : 'info'
          }
        >
          {result.message}
          {result.status === 'success' && (
            <>
              {' '}
              <Link
                className="font-semibold underline"
                to="/login"
                state={location.state?.from ? { from: location.state.from } : undefined}
              >
                Log in
              </Link>
              .
            </>
          )}
        </Alert>
        <DevelopmentAction action={result.developmentAction} />
        {result.status !== 'success' && result.status !== 'verifying' && (
          <form onSubmit={handleSubmit(onSubmit)} className="space-y-5" noValidate>
            {errors.root && <Alert>{errors.root.message}</Alert>}
            <FormField label="Email" htmlFor="email" error={errors.email}>
              <input
                id="email"
                type="email"
                autoComplete="email"
                className={inputClass}
                {...register('email')}
              />
            </FormField>
            <Button type="submit" loading={isSubmitting} className="w-full">
              Send a new link
            </Button>
          </form>
        )}
      </div>
    </AuthLayout>
  );
}
