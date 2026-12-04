import { useQuery } from '@tanstack/react-query';
import { useAuth } from '../auth/AuthProvider';
import type { Farm } from '../workspace/contracts';

/** Dairy has no subdivisions: the organization is the farm, so every dairy screen uses its own farm (no farm choice). */
export function useDairyFarm(): Farm | null {
  const { state, controller } = useAuth();
  const query = useQuery({ queryKey: ['organization-farm'], enabled: state.status === 'signedIn', staleTime: 5 * 60_000, queryFn: ({ signal }) => controller.organizationFarm(signal) });
  return query.data ?? null;
}
