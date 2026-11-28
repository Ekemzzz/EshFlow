import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { applyServerErrors } from '../lib/form-errors';
import { priorityLabels, priorityOptions } from '../lib/task-meta';
import { Alert } from './Alert';
import { Button } from './Button';
import { FormField, inputClass } from './FormField';
import { Modal } from './Modal';

const schema = z.object({
  title: z.string().trim().min(1, 'Give the task a title.').max(200),
  description: z.string().trim().max(2000).optional().or(z.literal('')),
  columnId: z.string().uuid('Choose a column.'),
  priority: z.enum(['low', 'medium', 'high', 'urgent']),
  assigneeId: z.string().optional().or(z.literal('')),
  dueDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'Use a valid date.')
    .optional()
    .or(z.literal('')),
});

export function TaskFormModal({
  title,
  submitLabel,
  initial,
  defaultColumnId,
  columns,
  members,
  onSubmit,
  onClose,
}) {
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: zodResolver(schema),
    defaultValues: {
      title: initial?.title ?? '',
      description: initial?.description ?? '',
      columnId: initial?.columnId ?? defaultColumnId ?? columns[0]?.id ?? '',
      priority: initial?.priority ?? 'medium',
      assigneeId: initial?.assigneeId ?? '',
      dueDate: initial?.dueDate ? initial.dueDate.slice(0, 10) : '',
    },
  });

  async function submit(data) {
    try {
      await onSubmit({
        title: data.title,
        description: data.description,
        columnId: data.columnId,
        priority: data.priority,
        assigneeId: data.assigneeId || null,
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
        <FormField label="Title" htmlFor="task-title" error={errors.title}>
          <input
            id="task-title"
            type="text"
            placeholder="Draft the landing page copy"
            className={inputClass}
            {...register('title')}
          />
        </FormField>
        <FormField
          label="Description (optional)"
          htmlFor="task-description"
          error={errors.description}
        >
          <textarea
            id="task-description"
            rows={3}
            placeholder="Add any details the assignee should know"
            className={inputClass}
            {...register('description')}
          />
        </FormField>
        <div className="grid gap-5 sm:grid-cols-2">
          <FormField label="Column" htmlFor="task-column" error={errors.columnId}>
            <select id="task-column" className={inputClass} {...register('columnId')}>
              {columns.map((column) => (
                <option key={column.id} value={column.id}>
                  {column.name}
                </option>
              ))}
            </select>
          </FormField>
          <FormField label="Priority" htmlFor="task-priority" error={errors.priority}>
            <select id="task-priority" className={inputClass} {...register('priority')}>
              {priorityOptions.map((option) => (
                <option key={option} value={option}>
                  {priorityLabels[option]}
                </option>
              ))}
            </select>
          </FormField>
        </div>
        <div className="grid gap-5 sm:grid-cols-2">
          <FormField label="Assignee" htmlFor="task-assignee" error={errors.assigneeId}>
            <select id="task-assignee" className={inputClass} {...register('assigneeId')}>
              <option value="">Unassigned</option>
              {members.map((member) => (
                <option key={member.userId} value={member.userId}>
                  {member.fullName}
                </option>
              ))}
            </select>
          </FormField>
          <FormField label="Deadline (optional)" htmlFor="task-due-date" error={errors.dueDate}>
            <input id="task-due-date" type="date" className={inputClass} {...register('dueDate')} />
          </FormField>
        </div>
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
