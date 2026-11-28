import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { applyServerErrors } from '../lib/form-errors';
import { Alert } from './Alert';
import { Button } from './Button';
import { FormField, inputClass } from './FormField';
import { Modal } from './Modal';

const schema = z.object({
  name: z.string().trim().min(2, 'Name must contain at least 2 characters.').max(100),
  description: z.string().trim().max(2000).optional().or(z.literal('')),
  dueDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'Use a valid date.')
    .optional()
    .or(z.literal('')),
});

export function ProjectFormModal({ title, submitLabel, initial, onSubmit, onClose }) {
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: zodResolver(schema),
    defaultValues: {
      name: initial?.name ?? '',
      description: initial?.description ?? '',
      dueDate: initial?.dueDate ? initial.dueDate.slice(0, 10) : '',
    },
  });

  async function submit(data) {
    try {
      await onSubmit({
        name: data.name,
        description: data.description,
        dueDate: data.dueDate || null,
      });
    } catch (error) {
      applyServerErrors(error, setError);
    }
  }

  return (
    <Modal title={title} onClose={onClose}>
      <form onSubmit={handleSubmit(submit)} className="space-y-5" noValidate>
        {errors.root && <Alert>{errors.root.message}</Alert>}
        <FormField label="Project name" htmlFor="project-name" error={errors.name}>
          <input
            id="project-name"
            type="text"
            placeholder="Website redesign"
            className={inputClass}
            {...register('name')}
          />
        </FormField>
        <FormField
          label="Description (optional)"
          htmlFor="project-description"
          error={errors.description}
        >
          <textarea
            id="project-description"
            rows={3}
            placeholder="What is this project about?"
            className={inputClass}
            {...register('description')}
          />
        </FormField>
        <FormField label="Deadline (optional)" htmlFor="project-due-date" error={errors.dueDate}>
          <input
            id="project-due-date"
            type="date"
            className={inputClass}
            {...register('dueDate')}
          />
        </FormField>
        <div className="flex justify-end gap-3">
          <Button type="button" onClick={onClose} className="bg-slate-700 hover:bg-slate-600">
            Cancel
          </Button>
          <Button type="submit" loading={isSubmitting}>
            {submitLabel}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
