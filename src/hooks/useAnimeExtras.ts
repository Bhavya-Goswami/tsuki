import { useQuery } from '@tanstack/react-query';
import {
  getCharacters,
  getExternalLinks,
  getRecommendations,
  getStreamingLinks,
  getThemes,
} from '../api/anivault';

const HOUR = 60 * 60 * 1000;

export function useAnimeExtras(malId: number) {
  const enabled = Number.isFinite(malId);
  const characters = useQuery({
    queryKey: ['characters', malId],
    queryFn: () => getCharacters(malId),
    enabled,
    staleTime: HOUR,
  });
  const themes = useQuery({
    queryKey: ['themes', malId],
    queryFn: () => getThemes(malId),
    enabled,
    staleTime: HOUR,
  });
  const recommendations = useQuery({
    queryKey: ['recommendations', malId],
    queryFn: () => getRecommendations(malId),
    enabled,
    staleTime: HOUR,
  });
  const external = useQuery({
    queryKey: ['external-links', malId],
    queryFn: () => getExternalLinks(malId),
    enabled,
    staleTime: HOUR,
  });
  const streaming = useQuery({
    queryKey: ['streaming-links', malId],
    queryFn: () => getStreamingLinks(malId),
    enabled,
    staleTime: HOUR,
  });
  return {
    characters: characters.data ?? [],
    themes: themes.data ?? null,
    recommendations: recommendations.data ?? [],
    external: external.data ?? [],
    streaming: streaming.data ?? [],
    pending: {
      characters: characters.isPending,
      themes: themes.isPending,
      recommendations: recommendations.isPending,
      links: external.isPending || streaming.isPending,
    },
  };
}