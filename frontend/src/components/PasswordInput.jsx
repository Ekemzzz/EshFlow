import { useState } from 'react';
import { inputBaseClass } from './FormField';

// Password field with a reveal toggle. react-hook-form registration props are
// spread straight onto the input, so callers keep using {...register('name')}.
export function PasswordInput({ id, autoComplete, ...field }) {
  const [visible, setVisible] = useState(false);

  return (
    <div className="relative mt-2">
      <input
        id={id}
        type={visible ? 'text' : 'password'}
        autoComplete={autoComplete}
        className={`${inputBaseClass} pr-12`}
        {...field}
      />
      <button
        type="button"
        onClick={() => setVisible((value) => !value)}
        aria-label={visible ? 'Hide password' : 'Show password'}
        aria-pressed={visible}
        aria-controls={id}
        className="absolute inset-y-0 right-0 flex w-12 items-center justify-center rounded-r-xl text-slate-500 transition hover:text-slate-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400/40"
      >
        <svg
          xmlns="http://www.w3.org/2000/svg"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          className="h-5 w-5"
          aria-hidden="true"
        >
          {visible ? (
            <>
              <path strokeLinecap="round" strokeLinejoin="round" d="M3 3l17.5 17.5" />
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                d="M10.6 5.7A10 10 0 0 1 12 5.5c6 0 9.5 6.5 9.5 6.5a17.7 17.7 0 0 1-3.3 4.2"
              />
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                d="M6.4 7.7A17.4 17.4 0 0 0 2.5 12S6 18.5 12 18.5a9.5 9.5 0 0 0 4.1-.9"
              />
              <path strokeLinecap="round" strokeLinejoin="round" d="M9.9 9.9a3 3 0 0 0 4.2 4.2" />
            </>
          ) : (
            <>
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12Z"
              />
              <circle cx="12" cy="12" r="3" />
            </>
          )}
        </svg>
      </button>
    </div>
  );
}
