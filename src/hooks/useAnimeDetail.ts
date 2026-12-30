import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { getAnimeInfo, getAnimeInfoFast, getSeason } from '../api/anivault';
import type { Anime, AnimeInfo } from '../api/types';
import { useMyList } from '../store/mylist';
import { getCachedAnime } from '../store/detailCache';
import { stripHtml } from '../utils/text';
import { normalizeSeason } from './useHomeFeed';

function fillGaps(a: Anime, b: Anime | null): Anime {
  if (!b) return a;
  return {
    ...a,
    poster: a.poster ?? b.poster,
    banner: a.banner ?? b.banner,
    score: a.score ?? b.score,
    genres: a.genres.length ? a.genres : b.genres,
    episodes: a.episodes ?? b.episodes,
    format: a.format ?? b.format,
    status: a.status ?? b.status,
    synopsis: a.synopsis ?? b.synopsis,
    titleEnglish: a.titleEnglish ?? b.titleEnglish,
    titleRomaji: a.titleRomaji ?? b.titleRomaji,
    titleJapanese: a.titleJapanese ?? b.titleJapanese,
    season: a.season ?? b.season,
    seasonYear: a.seasonYear ?? b.seasonYear,
    startYear: a.startYear ?? b.startYear,
  };
}

const MAL_STATUS: Record<string, string> = {
  'Currently Airing': 'RELEASING',
  'Finished Airing': 'FINISHED',
  'Not yet aired': 'NOT_YET_RELEASED',
};

function fromInfo(info: AnimeInfo, malId: number): Anime {
  const year = info.premiered?.match(/(\d{4})\s*$/)?.[1];
  const startYear = info.aired?.match(/\d{4}/)?.[0];
  const season = info.season ?? info.premiered?.match(/^([A-Za-z]+)/)?.[1]?.toUpperCase();
  return {
    malId,
    title: info.titleEnglish || info.title || 'Unknown title',
    titleEnglish: info.titleEnglish,
    titleRomaji: info.title,
    titleJapanese: info.titleJapanese,
    poster: info.poster,
    banner: info.cover,
    // MAL scores are 0–10; the app-wide convention is AniList's 0–100.
    score: info.score ? Math.round(info.score * 10) : null,
    genres: info.genres ?? [],
    episodes: info.episodes,
    format: info.type,
    status: info.status ? (MAL_STATUS[info.status] ?? null) : null,
    synopsis: stripHtml(info.synopsis),
    season: season ?? null,
    seasonYear: info.seasonYear ?? (year ? Number(year) : undefined),
    startYear: startYear ? Number(startYear) : undefined,
  };
}

export function useAnimeDetail(malId: number) {
  const { items } = useMyList();
  const seasonQuery = useQuery({
    queryKey: ['season'],
    queryFn: getSeason,
    staleTime: 10 * 60 * 1000,
  });

  // AniList paints the page; the slower MAL scrape only fills the About grid.
  const fastQuery = useQuery({
    queryKey: ['anime-info-fast', malId],
    queryFn: () => getAnimeInfoFast(malId),
    enabled: Number.isFinite(malId),
    staleTime: 60 * 60 * 1000,
  });

  const infoQuery = useQuery({
    queryKey: ['anime-info', malId],
    queryFn: () => getAnimeInfo(malId),
    enabled: Number.isFinite(malId),
    staleTime: 60 * 60 * 1000,
  });

  const fromSeason = useMemo(() => {
    const data = seasonQuery.data;
    const m = data?.media.find((x) => x.idMal === malId);
    return m && data ? normalizeSeason(m, data.seasonYear) : null;
  }, [seasonQuery.data, malId]);

  const anime = useMemo(() => {
    const known = getCachedAnime(malId) ?? items.find((a) => a.malId === malId) ?? null;
    const raw = infoQuery.data ?? fastQuery.data;
    const info = raw ? fromInfo(raw, malId) : null;
    const base = known ?? fromSeason;
    if (base) return fillGaps(base, info);
    return info;
  }, [malId, items, fromSeason, infoQuery.data, fastQuery.data]);

  return {
    anime,
    info: infoQuery.data ?? null,
    infoPending: infoQuery.isPending,
    isLoading: !anime && fastQuery.fetchStatus === 'fetching',
    isError: !anime && fastQuery.isError && infoQuery.isError,
    refetch: () => {
      fastQuery.refetch();
      infoQuery.refetch();
      seasonQuery.refetch();
    },
  };
}