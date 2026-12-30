import { useQuery } from '@tanstack/react-query';
import { getSeriesTimeline } from '../api/anivault';

export function useFranchise(malId: number) {
  const query = useQuery({
    queryKey: ['franchise', malId],
    queryFn: () => getSeriesTimeline(malId),
    enabled: Number.isFinite(malId),
    staleTime: 6 * 60 * 60 * 1000,
  });
  return {
    entries: query.data ?? [],
    isPending: query.isPending,
    isError: query.isError,
  };
}
