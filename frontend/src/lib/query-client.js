import { QueryClient } from '@tanstack/react-query';

// PostgreSQL stays the source of truth; socket events invalidate or patch
// these caches so collaborators see changes without manual refreshes.
export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      retry: 1,
      refetchOnWindowFocus: false,
    },
  },
});
