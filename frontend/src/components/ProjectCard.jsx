import { Link } from 'react-router-dom';
import { formatDate, isOverdue } from '../lib/format-date';
import { ProgressBar } from './ProgressBar';

export function ProjectCard({ project }) {
  const overdue = !project.archivedAt && isOverdue(project.dueDate);

  return (
    <Link
      to={`/projects/${project.id}`}
      className="block rounded-2xl border border-slate-800 bg-slate-900 p-5 transition hover:border-indigo-500/50 hover:bg-slate-900/70"
    >
      <div className="flex items-start justify-between gap-3">
        <h3 className="text-lg font-semibold text-slate-100">{project.name}</h3>
        {project.archivedAt && (
          <span className="rounded-full border border-slate-700 px-2 py-0.5 text-xs font-semibold text-slate-400">
            Archived
          </span>
        )}
      </div>
      {project.description && (
        <p className="mt-2 line-clamp-2 text-sm leading-6 text-slate-400">{project.description}</p>
      )}
      <div className="mt-4">
        <div className="flex items-center justify-between text-xs text-slate-500">
          <span>
            {project.doneTasks} of {project.totalTasks} tasks done
          </span>
          <span>{project.progressPercent}%</span>
        </div>
        <div className="mt-2">
          <ProgressBar percent={project.progressPercent} />
        </div>
      </div>
      <div className="mt-4 flex flex-wrap items-center gap-3 text-xs">
        {project.dueDate ? (
          <span className={overdue ? 'font-semibold text-rose-400' : 'text-slate-400'}>
            {overdue ? 'Overdue · ' : 'Due '}
            {formatDate(project.dueDate)}
          </span>
        ) : (
          <span className="text-slate-600">No deadline</span>
        )}
        <span className="text-slate-600">by {project.createdByName}</span>
      </div>
    </Link>
  );
}
