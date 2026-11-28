import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Alert } from '../components/Alert';
import { AuthLayout } from '../components/AuthLayout';
import { Button } from '../components/Button';
import { useAuth } from '../features/auth/use-auth';
import { acceptInvitation, previewInvitation } from '../features/team/invitation-service';
import { roleLabels } from '../features/workspaces/permissions';
import { useWorkspaces } from '../features/workspaces/use-workspaces';
import { formatDate } from '../lib/format-date';

export default function AcceptInvitationPage() {
  const [searchParams] = useSearchParams();
  const token = searchParams.get('token');
  const navigate = useNavigate();
  const { status: authStatus, user, logout } = useAuth();
  const { reload, selectWorkspace } = useWorkspaces();
  const attempted = useRef(false);
  const [preview, setPreview] = useState({
    status: token ? 'loading' : 'error',
    invitation: null,
    message: token ? '' : 'This invitation link is missing its token.',
  });
  const [accepting, setAccepting] = useState(false);
  const [acceptError, setAcceptError] = useState('');

  const returnPath = `/accept-invitation${token ? `?token=${encodeURIComponent(token)}` : ''}`;

  useEffect(() => {
    if (!token || attempted.current) return;
    attempted.current = true;
    previewInvitation(token)
      .then((data) => setPreview({ status: 'ready', invitation: data.invitation, message: '' }))
      .catch((error) => setPreview({ status: 'error', invitation: null, message: error.message }));
  }, [token]);

  async function handleAccept() {
    setAccepting(true);
    setAcceptError('');
    try {
      const { workspace } = await acceptInvitation(token);
      await reload();
      selectWorkspace(workspace.id);
      navigate('/', { replace: true });
    } catch (error) {
      setAcceptError(error.message);
      setAccepting(false);
    }
  }

  async function handleSwitchAccount() {
    setAcceptError('');
    try {
      await logout();
    } catch {
      setAcceptError('Logout failed. Please try again.');
    }
  }

  const invitation = preview.invitation;
  const emailMismatch =
    authStatus === 'authenticated' && invitation && user.email !== invitation.email;

  return (
    <AuthLayout
      title="Join the workspace"
      description="Accept your invitation to start collaborating with the team."
      footer={
        <Link className="text-indigo-400 hover:underline" to="/login">
          Back to login
        </Link>
      }
    >
      <div className="space-y-5">
        {preview.status === 'loading' && (
          <p className="text-sm text-slate-400" role="status">
            Checking your invitation…
          </p>
        )}
        {preview.status === 'error' && <Alert>{preview.message}</Alert>}

        {preview.status === 'ready' && (
          <>
            <div className="rounded-xl border border-slate-800 bg-slate-950/50 p-4">
              <p className="text-lg font-semibold text-slate-100">{invitation.workspaceName}</p>
              <p className="mt-1 text-sm leading-6 text-slate-400">
                {invitation.invitedByName} invited <strong>{invitation.email}</strong> to join as{' '}
                {roleLabels[invitation.role]}. The link expires {formatDate(invitation.expiresAt)}.
              </p>
            </div>

            {acceptError && <Alert>{acceptError}</Alert>}

            {authStatus === 'loading' && (
              <p className="text-sm text-slate-400" role="status">
                Restoring your session…
              </p>
            )}

            {authStatus === 'unauthenticated' && (
              <div className="space-y-3">
                <p className="text-sm leading-6 text-slate-400">
                  Log in with <strong>{invitation.email}</strong> to accept. New to Eshflow? Create
                  an account with that email first — the invitation will be waiting.
                </p>
                <Link to="/login" state={{ from: { pathname: returnPath } }}>
                  <Button type="button" className="w-full">
                    Log in to accept
                  </Button>
                </Link>
                <Link to="/register" state={{ from: { pathname: returnPath } }}>
                  <Button type="button" className="w-full bg-slate-700 hover:bg-slate-600">
                    Create an account
                  </Button>
                </Link>
              </div>
            )}

            {emailMismatch && (
              <div className="space-y-3">
                <Alert tone="info">
                  You are logged in as {user.email}, but this invitation was sent to{' '}
                  {invitation.email}. Log in with the invited email to accept it.
                </Alert>
                <Button
                  type="button"
                  onClick={handleSwitchAccount}
                  className="w-full bg-slate-700 hover:bg-slate-600"
                >
                  Log in with a different account
                </Button>
              </div>
            )}

            {authStatus === 'authenticated' && !emailMismatch && (
              <Button type="button" loading={accepting} onClick={handleAccept} className="w-full">
                Accept invitation
              </Button>
            )}
          </>
        )}
      </div>
    </AuthLayout>
  );
}
