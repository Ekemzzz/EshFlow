export function Alert({ tone = 'error', children }) {
  const tones = {
    error: 'border-rose-500/30 bg-rose-500/10 text-rose-200',
    success: 'border-emerald-500/30 bg-emerald-500/10 text-emerald-200',
    info: 'border-indigo-500/30 bg-indigo-500/10 text-indigo-200',
  };

  return (
    <div className={`rounded-xl border p-4 text-sm leading-6 ${tones[tone]}`} role="status">
      {children}
    </div>
  );
}
