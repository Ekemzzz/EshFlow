export function ProgressBar({ percent }) {
  return (
    <div
      className="h-2 w-full overflow-hidden rounded-full bg-slate-800"
      role="progressbar"
      aria-valuenow={percent}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-label="Project progress"
    >
      <div
        className={`h-full rounded-full ${percent === 100 ? 'bg-emerald-500' : 'bg-indigo-500'}`}
        style={{ width: `${percent}%` }}
      />
    </div>
  );
}
