import { activityLabels } from '../lib/activity-meta';
import { formatDate } from '../lib/format-date';

export function ActivityFeed({ entries, emptyText = 'No activity yet.' }) {
  if (entries.length === 0) {
    return <p className="mt-3 text-sm text-slate-500">{emptyText}</p>;
  }
  return (
    <ul className="mt-3 space-y-3">
      {entries.map((entry) => (
        <li key={entry.id} className="text-sm leading-6">
          <p className="text-slate-300">
            <span className="font-semibold text-slate-100">{entry.userName}</span>{' '}
            {activityLabels[entry.action] ?? entry.action}
            {entry.projectName && <span className="text-slate-500"> · {entry.projectName}</span>}
          </p>
          <p className="text-xs text-slate-500">
            {formatDate(entry.createdAt, { withTime: true })}
          </p>
        </li>
      ))}
    </ul>
  );
}
