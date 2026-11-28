import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { AuthContext } from './auth-context';
import { ProtectedRoute } from './ProtectedRoute';
import { PublicRoute } from './PublicRoute';

function renderGuarded(status) {
  return render(
    <AuthContext.Provider value={{ status }}>
      <MemoryRouter initialEntries={['/dashboard']}>
        <Routes>
          <Route element={<ProtectedRoute />}>
            <Route path="/dashboard" element={<div>protected board</div>} />
          </Route>
          <Route path="/login" element={<div>login screen</div>} />
        </Routes>
      </MemoryRouter>
    </AuthContext.Provider>,
  );
}

describe('ProtectedRoute', () => {
  it('shows a status announcement while the session is being restored', () => {
    renderGuarded('loading');
    expect(screen.getByRole('status')).toHaveTextContent('Restoring your session');
  });

  it('sends unauthenticated visitors to the login page', () => {
    renderGuarded('unauthenticated');
    expect(screen.getByText('login screen')).toBeInTheDocument();
    expect(screen.queryByText('protected board')).not.toBeInTheDocument();
  });

  it('renders the protected outlet only once authenticated', () => {
    renderGuarded('authenticated');
    expect(screen.getByText('protected board')).toBeInTheDocument();
  });
});

function renderPublic(status) {
  return render(
    <AuthContext.Provider value={{ status }}>
      <MemoryRouter initialEntries={['/login']}>
        <Routes>
          <Route element={<PublicRoute />}>
            <Route path="/login" element={<div>login form</div>} />
          </Route>
          <Route path="/" element={<div>protected board</div>} />
        </Routes>
      </MemoryRouter>
    </AuthContext.Provider>,
  );
}

describe('PublicRoute', () => {
  it('keeps auth pages reachable while signed out', () => {
    renderPublic('unauthenticated');
    expect(screen.getByText('login form')).toBeInTheDocument();
  });

  it('redirects signed-in users away from login screens', () => {
    renderPublic('authenticated');
    expect(screen.queryByText('login form')).not.toBeInTheDocument();
    expect(screen.getByText('protected board')).toBeInTheDocument();
  });
});
