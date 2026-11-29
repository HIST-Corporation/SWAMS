import { useQuery } from '@tanstack/react-query';
import { fetchTeamDirectory } from '../api.js';
import { teamKeys } from '../keys.js';

/** The team directory; `scope` says whether the server sent a pod or the org. */
export function useTeamDirectory() {
  const query = useQuery({
    queryKey: teamKeys.directory(),
    queryFn: fetchTeamDirectory,
    staleTime: 30_000,
  });
  return {
    isLoading: query.isLoading,
    error: query.error,
    refetch: query.refetch,
    rows: query.data?.rows ?? [],
    scope: query.data?.scope ?? null,
  };
}
