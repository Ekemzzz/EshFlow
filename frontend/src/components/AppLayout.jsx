import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Outlet } from 'react-router-dom';
import { AppHeader } from './AppHeader';
import { AssistantPanel } from './AssistantPanel';
import * as assistantService from '../features/assistant/assistant-service';
import { useWorkspaces } from '../features/workspaces/use-workspaces';

export function AppLayout() {
  const { selectedWorkspace } = useWorkspaces();
  const workspaceId = selectedWorkspace?.id ?? null;
  const [assistantOpen, setAssistantOpen] = useState(false);

  // One small GET decides whether the trigger is usable, so a server with no AI
  // provider configured still boots and renders the whole app.
  const statusQuery = useQuery({
    queryKey: ['assistant-status', workspaceId],
    queryFn: () => assistantService.getAssistantStatus(workspaceId),
    enabled: Boolean(workspaceId),
    staleTime: 5 * 60_000,
  });
  const assistantEnabled = statusQuery.data?.enabled === true;

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100">
      <AppHeader
        assistantEnabled={assistantEnabled}
        assistantOpen={assistantOpen}
        onToggleAssistant={() => setAssistantOpen((value) => !value)}
      />
      <Outlet />
      {/* Re-keyed on the workspace so switching forgets the other workspace's
          conversation instead of carrying it into the next one. */}
      <AssistantPanel
        key={workspaceId ?? 'none'}
        workspaceId={workspaceId}
        open={assistantOpen}
        enabled={assistantEnabled}
        onClose={() => setAssistantOpen(false)}
      />
    </div>
  );
}
