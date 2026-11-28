import { Link } from 'react-router-dom';
import { AuthLayout } from '../components/AuthLayout';

export default function NotFoundPage() {
  return (
    <AuthLayout title="Page not found" description="The page you requested does not exist.">
      <Link
        to="/"
        className="inline-block rounded-xl bg-indigo-500 px-4 py-3 font-semibold text-white hover:bg-indigo-400"
      >
        Return home
      </Link>
    </AuthLayout>
  );
}
