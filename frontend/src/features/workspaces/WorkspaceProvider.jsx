import { useCallback, useEffect, useMemo, useState } from 'react';
import { useAuth } from '../auth/use-auth';
import { WorkspaceContext } from './workspace-context';
import * as workspaceService from './workspace-service';

const STORAGE_KEY = 'eshflow.selectedWorkspace';

function readStoredWorkspaceId() {
  try {
    return localStorage.getItem(STORAGE_KEY);
  } catch {
    return null;
  }
}

function storeWorkspaceId(workspaceId) {
  try {
    if (workspaceId) localStorage.setItem(STORAGE_KEY, workspaceId);
    else localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Storage can be unavailable (private browsing); selection stays in memory.
  }
}

async function fetchWorkspaceState(userId) {
  const { workspaces } = await workspaceService.listWorkspaces();
  const storedId = readStoredWorkspaceId();
  const selected = workspaces.find((workspace) => workspace.id === storedId) || workspaces[0];
  storeWorkspaceId(selected?.id ?? null);
  return { userId, status: 'ready', workspaces, selectedId: selected?.id ?? null };
}

const emptyState = { userId: null, status: 'idle', workspaces: [], selectedId: null };

export function WorkspaceProvider({ children }) {
  const { status: authStatus, user } = useAuth();
  const userId = authStatus === 'authenticated' ? user.id : null;
  const [state, setState] = useState({ ...emptyState, status: 'loading' });

  useEffect(() => {
    if (!userId) {
      storeWorkspaceId(null);
      return undefined;
    }

    let cancelled = false;
    fetchWorkspaceState(userId)
      .then((nextState) => {
        if (!cancelled) setState(nextState);
      })
      .catch(() => {
        if (!cancelled) setState({ userId, status: 'error', workspaces: [], selectedId: null });
      });
    return () => {
      cancelled = true;
    };
  }, [userId]);

  const current = useMemo(
    () =>
      userId && state.userId === userId
        ? state
        : { ...emptyState, status: userId ? 'loading' : 'idle' },
    [userId, state],
  );

  const selectWorkspace = useCallback((workspaceId) => {
    // Functional update so a selection right after reload() sees fresh data.
    setState((previous) => {
      if (!previous.workspaces.some((workspace) => workspace.id === workspaceId)) {
        return previous;
      }
      storeWorkspaceId(workspaceId);
      return { ...previous, selectedId: workspaceId };
    });
  }, []);

  const createWorkspace = useCallback(async (data) => {
    const { workspace } = await workspaceService.createWorkspace(data);
    storeWorkspaceId(workspace.id);
    setState((previous) => ({
      ...previous,
      status: 'ready',
      workspaces: [...previous.workspaces, workspace],
      selectedId: workspace.id,
    }));
    return workspace;
  }, []);

  const updateWorkspace = useCallback(
    async (data) => {
      const { workspace } = await workspaceService.updateWorkspace(current.selectedId, data);
      setState((previous) => ({
        ...previous,
        workspaces: previous.workspaces.map((entry) =>
          entry.id === workspace.id ? workspace : entry,
        ),
      }));
      return workspace;
    },
    [current.selectedId],
  );

  const reload = useCallback(async () => {
    if (!userId) return;
    const nextState = await fetchWorkspaceState(userId);
    setState(nextState);
  }, [userId]);

  const selectedWorkspace =
    current.workspaces.find((workspace) => workspace.id === current.selectedId) ?? null;

  const value = useMemo(
    () => ({
      status: current.status,
      workspaces: current.workspaces,
      selectedWorkspace,
      selectWorkspace,
      createWorkspace,
      updateWorkspace,
      reload,
    }),
    [current, selectedWorkspace, selectWorkspace, createWorkspace, updateWorkspace, reload],
  );

  return <WorkspaceContext.Provider value={value}>{children}</WorkspaceContext.Provider>;
}
