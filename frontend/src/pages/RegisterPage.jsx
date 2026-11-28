import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { Alert } from '../components/Alert';
import { AuthLayout } from '../components/AuthLayout';
import { Button } from '../components/Button';
import { FormField, inputClass } from '../components/FormField';
import { registerSchema } from '../features/auth/auth-schemas';
import { register as registerAccount } from '../features/auth/auth-service';
import { applyServerErrors } from '../lib/form-errors';

export default function RegisterPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: zodResolver(registerSchema),
    defaultValues: { fullName: '', email: '', password: '', confirmPassword: '' },
  });

  async function onSubmit(data) {
    try {
      const { confirmPassword: _confirmPassword, ...account } = data;
      const result = await registerAccount(account);
      navigate(`/verify-email?email=${encodeURIComponent(account.email)}`, {
        state: {
          message: result.message,
          developmentAction: result.developmentAction,
          // Keep invitation return paths alive through register → verify → login.
          from: location.state?.from,
        },
      });
    } catch (error) {
      applyServerErrors(error, setError);
    }
  }

  return (
    <AuthLayout
      title="Create your account"
      description="Start with a secure account, then create your workspace."
      footer={
        <>
          Already registered?{' '}
          <Link className="text-indigo-400 hover:underline" to="/login">
            Log in
          </Link>
        </>
      }
    >
      <form onSubmit={handleSubmit(onSubmit)} className="space-y-5" noValidate>
        {errors.root && <Alert>{errors.root.message}</Alert>}
        <FormField label="Full name" htmlFor="fullName" error={errors.fullName}>
          <input
            id="fullName"
            autoComplete="name"
            className={inputClass}
            {...register('fullName')}
          />
        </FormField>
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
          Create account
        </Button>
      </form>
    </AuthLayout>
  );
}
