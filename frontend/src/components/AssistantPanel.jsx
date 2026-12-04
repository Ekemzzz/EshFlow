import { useEffect, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useAssistant } from '../features/assistant/use-assistant';
import * as workspaceService from '../features/workspaces/workspace-service';
import { AssistantActionCard } from './AssistantActionCard';
import { AssistantMessage } from './AssistantMessage';

// A right-hand drawer available on every page inside a workspace. It reads the
// workspace and proposes changes; it never makes one. The transcript lives only
// in memory, so closing the tab forgets it.

function suggestionChips(dashboard) {
  const chips = [];
  const overdue = dashboard?.metrics?.overdueTasks ?? 0;
  if (overdue > 0) chips.push('What is late this week?');

  const project = dashboard?.projects?.[0];
  if (project?.name) chips.push(`Summarise ${project.name}`);

  const busiest = [...(dashboard?.team ?? [])].sort(
    (a, b) => (b.openTasks ?? 0) - (a.openTasks ?? 0),
  )[0];
  if (busiest?.openTasks > 0) {
    chips.push(`What is ${busiest.fullName.split(' ')[0]} working on?`);
  }

  if (!chips.length) chips.push('What should I look at first?');
  return chips.slice(0, 3);
}

export function AssistantPanel({ workspaceId, open, onClose, enabled }) {
  const assistant = useAssistant(workspaceId);
  const [draft, setDraft] = useState('');
  const inputRef = useRef(null);
  const listRef = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    inputRef.current?.focus();

    const onKey = (event) => {
      if (event.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose, open]);

  const dashboardQuery = useQuery({
    queryKey: ['dashboard', workspaceId],
    queryFn: () => workspaceService.getDashboard(workspaceId),
    enabled: open && enabled && Boolean(workspaceId),
    staleTime: 60_000,
  });

  // Keep the newest turn in view as it arrives, without scrolling the page
  // underneath the drawer.
  useEffect(() => {
    const list = listRef.current;
    if (list) list.scrollTop = list.scrollHeight;
  }, [assistant.messages, assistant.progress, open]);

  const ask = (text) => {
    setDraft('');
    assistant.send(text);
  };

  // Mounted but hidden would leave the drawer tabbable behind the page; the
  // transcript lives in the hook, so returning null here loses nothing.
  if (!open) return null;

  return (
    <>
      <div aria-hidden onClick={onClose} className="fixed inset-0 z-40 bg-slate-950/70" />
      <aside
        role="dialog"
        aria-modal="true"
        aria-label="Assistant"
        className="fixed inset-y-0 right-0 z-50 flex w-full flex-col border-slate-800 bg-slate-900 shadow-2xl md:w-[380px] md:border-l"
      >
        <div className="flex items-center gap-3 border-b border-slate-800 px-4 py-3">
          <h2 className="text-sm font-semibold text-slate-100">Assistant</h2>
          <p className="ml-auto text-xs text-slate-500">Reads this workspace. Writes nothing.</p>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close assistant"
            className="-mr-1 rounded-lg p-2 text-slate-400 hover:bg-slate-800 hover:text-slate-100"
          >
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth={2}
              aria-hidden
              className="h-5 w-5"
            >
              <path strokeLinecap="round" d="M6 6l12 12M18 6 6 18" />
            </svg>
          </button>
        </div>

        <div ref={listRef} className="min-h-0 flex-1 space-y-3 overflow-y-auto px-4 py-4">
          {!enabled && (
            <p className="rounded-xl border border-slate-800 bg-slate-950/60 px-3 py-2.5 text-sm text-slate-400">
              The assistant is switched off on this server. Set an AI provider in the backend
              environment to turn it on.
            </p>
          )}

          {enabled && assistant.messages.length === 0 && (
            <div className="space-y-3 py-2">
              <p className="text-sm text-slate-400">
                Ask about tasks, people or deadlines in this workspace. Anything that changes your
                board comes back as a card you confirm.
              </p>
              <div className="flex flex-wrap gap-2">
                {suggestionChips(dashboardQuery.data).map((chip) => (
                  <button
                    key={chip}
                    type="button"
                    disabled={assistant.pending}
                    onClick={() => ask(chip)}
                    className="rounded-full border border-slate-700 px-3 py-1.5 text-xs text-slate-300 hover:border-indigo-400 hover:text-indigo-200 disabled:opacity-50"
                  >
                    {chip}
                  </button>
                ))}
              </div>
            </div>
          )}

          {assistant.messages.map((message) => (
            <div key={message.id} className="space-y-2">
              <AssistantMessage role={message.role}>{message.text}</AssistantMessage>
              {(message.actions ?? []).map((action) => (
                <AssistantActionCard
                  key={action.id}
                  action={action}
                  busy={assistant.busyAction === action.id}
                  onApply={assistant.applyAction}
                  onDiscard={assistant.discardAction}
                  loadColumns={assistant.loadColumns}
                />
              ))}
            </div>
          ))}

          {assistant.pending && (
            <p className="pl-1 text-xs text-slate-500" role="status">
              {assistant.progress || 'Thinking'}…
            </p>
          )}

          {assistant.error && (
            <p className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-sm text-rose-200">
              {assistant.error}
            </p>
          )}
        </div>

        <form
          className="flex gap-2 border-t border-slate-800 px-4 py-3"
          onSubmit={(event) => {
            event.preventDefault();
            ask(draft);
          }}
        >
          <input
            ref={inputRef}
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            maxLength={500}
            disabled={!enabled || assistant.pending}
            placeholder={enabled ? 'Ask about this workspace' : 'Assistant unavailable'}
            aria-label="Message the assistant"
            className="min-w-0 flex-1 rounded-xl border border-slate-700 bg-slate-950 px-3 py-2.5 text-sm text-slate-100 outline-none transition placeholder:text-slate-600 focus:border-indigo-400 disabled:opacity-60"
          />
          <button
            type="submit"
            disabled={!enabled || assistant.pending || !draft.trim()}
            className="shrink-0 rounded-xl bg-indigo-500 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-indigo-400 disabled:cursor-not-allowed disabled:opacity-60"
          >
            Send
          </button>
        </form>
      </aside>
    </>
  );
}
