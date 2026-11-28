import { Alert } from './Alert';

export function DevelopmentAction({ action }) {
  if (!action) return null;

  return (
    <Alert tone="info">
      Development email delivery is disabled.{' '}
      <a href={action.url} className="font-semibold underline">
        Continue with the development link
      </a>
      .
    </Alert>
  );
}
