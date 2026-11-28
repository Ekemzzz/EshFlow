import { zodResolver } from '@hookform/resolvers/zod';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { Link } from 'react-router-dom';
import { z } from 'zod';
import { Alert } from '../components/Alert';
import { AuthLayout } from '../components/AuthLayout';
import { Button } from '../components/Button';
import { DevelopmentAction } from '../components/DevelopmentAction';
import { FormField, inputClass } from '../components/FormField';
import { emailSchema } from '../features/auth/auth-schemas';
import { forgotPassword } from '../features/auth/auth-service';
import { applyServerErrors } from '../lib/form-errors';

const schema = z.object({ email: emailSchema });

export default function ForgotPasswordPage() {
  const [result, setResult] = useState(null);
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm({ resolver: zodResolver(schema), defaultValues: { email: '' } });

  async function onSubmit(data) {
    try {
      setResult(await forgotPassword(data.email));
    } catch (error) {
      applyServerErrors(error, setError);
    }
  }

  return (
    <AuthLayout
      title="Reset your password"
      description="Enter your email and we will send a secure reset link."
      footer={
        <Link className="text-indigo-400 hover:underline" to="/login">
          Back to login
        </Link>
      }
    >
      {result ? (
        <div className="space-y-4">
          <Alert tone="success">{result.message}</Alert>
          <DevelopmentAction action={result.developmentAction} />
        </div>
      ) : (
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
            Send reset link
          </Button>
        </form>
      )}
    </AuthLayout>
  );
}
