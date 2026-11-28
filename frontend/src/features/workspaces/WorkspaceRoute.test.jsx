import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { WorkspaceContext } from './workspace-context';
import { WorkspaceRoute } from './WorkspaceRoute';

function renderRoute(value, initialEntries = ['/']) {
  return render(
    <WorkspaceContext.Provider value={value}>
      <MemoryRouter initialEntries={initialEntries}>
        <Routes>
          <Route element={<WorkspaceRoute />}>
            <Route path="/" element={<div>workspace content</div>} />
          </Route>
          <Route path="/onboarding" element={<div>onboarding screen</div>} />
        </Routes>
      </MemoryRouter>
    </WorkspaceContext.Provider>,
  );
}

describe('WorkspaceRoute', () => {
  it('announces loading instead of flashing protected content', () => {
    renderRoute({ status: 'loading', workspaces: [], reload: vi.fn() });
    expect(screen.getByRole('status')).toHaveTextContent('Loading your workspaces');
    expect(screen.queryByText('workspace content')).not.toBeInTheDocument();
  });

  it('sends brand-new users with no workspaces to onboarding', () => {
    renderRoute({ status: 'ready', workspaces: [], reload: vi.fn() });
    expect(screen.getByText('onboarding screen')).toBeInTheDocument();
  });

  it('renders protected content once a workspace is selected', () => {
    renderRoute({
      status: 'ready',
      workspaces: [{ id: 'ws-1', name: 'Acme', role: 'owner' }],
      reload: vi.fn(),
    });
    expect(screen.getByText('workspace content')).toBeInTheDocument();
  });

  it('offers a retry affordance when workspaces fail to load', async () => {
    const reload = vi.fn().mockResolvedValue(undefined);
    renderRoute({ status: 'error', workspaces: [], reload });
    expect(screen.getByRole('status')).toHaveTextContent('could not be loaded');
    screen.getByRole('button', { name: 'Retry' }).click();
    await vi.waitFor(() => expect(reload).toHaveBeenCalled());
  });
});
