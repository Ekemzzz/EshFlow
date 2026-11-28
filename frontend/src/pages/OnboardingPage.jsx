import { zodResolver } from '@hookform/resolvers/zod';
import { useForm, useWatch } from 'react-hook-form';
import { useNavigate } from 'react-router-dom';
import { z } from 'zod';
import { Alert } from '../components/Alert';
import { AuthLayout } from '../components/AuthLayout';
import { Button } from '../components/Button';
import { FormField, inputClass } from '../components/FormField';
import { useWorkspaces } from '../features/workspaces/use-workspaces';
import { applyServerErrors } from '../lib/form-errors';

const schema = z.object({
  name: z.string().trim().min(2, 'Name must contain at least 2 characters.').max(100),
  slug: z
    .string()
    .trim()
    .toLowerCase()
    .max(100)
    .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'Use lowercase letters, numbers, and hyphens.')
    .optional()
    .or(z.literal('')),
});

function slugPreview(name) {
  return name
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

export default function OnboardingPage() {
  const { workspaces, createWorkspace } = useWorkspaces();
  const navigate = useNavigate();
  const isFirstWorkspace = workspaces.length === 0;
  const {
    register,
    handleSubmit,
    setError,
    control,
    formState: { errors, isSubmitting },
  } = useForm({ resolver: zodResolver(schema), defaultValues: { name: '', slug: '' } });
  const nameValue = useWatch({ control, name: 'name' });

  async function onSubmit(data) {
    try {
      await createWorkspace({ name: data.name, ...(data.slug ? { slug: data.slug } : {}) });
      navigate('/', { replace: true });
    } catch (error) {
      applyServerErrors(error, setError);
    }
  }

  return (
    <AuthLayout
      title={isFirstWorkspace ? 'Create your first workspace' : 'Create a workspace'}
      description={
        isFirstWorkspace
          ? 'A workspace is where your team organizes projects and tasks. You will be its owner.'
          : 'Add another workspace for a different team or product. You will be its owner.'
      }
    >
      <form onSubmit={handleSubmit(onSubmit)} className="space-y-5" noValidate>
        {errors.root && <Alert>{errors.root.message}</Alert>}
        <FormField label="Workspace name" htmlFor="name" error={errors.name}>
          <input
            id="name"
            type="text"
            autoComplete="organization"
            placeholder="Acme Inc"
            className={inputClass}
            {...register('name')}
          />
        </FormField>
        <FormField label="Slug (optional)" htmlFor="slug" error={errors.slug}>
          <input
            id="slug"
            type="text"
            placeholder={slugPreview(nameValue) || 'acme-inc'}
            className={inputClass}
            {...register('slug')}
          />
          <p className="mt-2 text-xs text-slate-500">
            Used in URLs. Leave blank to generate it from the name.
          </p>
        </FormField>
        <Button type="submit" loading={isSubmitting} className="w-full">
          Create workspace
        </Button>
      </form>
    </AuthLayout>
  );
}
