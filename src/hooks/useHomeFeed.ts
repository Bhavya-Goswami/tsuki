import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { getManyAnimeImages, getSeason, getTopBanners } from '../api/anivault';
import type { Anime, AnimeImages, SeasonAnime } from '../api/types';
import { stripHtml } from '../utils/text';

export interface HomeRow {
  key: string;
  title: string;
  tag?: string;
  items: Anime[];
  variant?: 'ranked' | 'score' | 'wide';
}

export function normalizeSeason(m: SeasonAnime, seasonYear: number): Anime | null {
  if (!m.idMal) return null;
  const title = m.title.english || m.title.romaji;
  if (!title) return null;
  return {
    malId: m.idMal,
    title,
    titleEnglish: m.title.english,
    titleRomaji: m.title.romaji,
    titleJapanese: m.title.native,
    poster: m.coverImage.extraLarge || m.coverImage.large,
    banner: m.bannerImage,
    score: m.averageScore,
    genres: m.genres ?? [],
    episodes: m.episodes,
    format: m.format,
    status: m.status,
    synopsis: stripHtml(m.description),
    season: m.season,
    seasonYear: m.seasonYear ?? seasonYear,
    startYear: m.startDate?.year ?? undefined,
  };
}

function normalizeImages(img: AnimeImages): Anime | null {
  if (!img.title || !img.poster) return null;
  return {
    malId: img.idMal,
    title: img.title,
    poster: img.posterOriginal || img.poster,
    banner: img.cover || img.coverOriginal,
    score: null,
    genres: [],
    episodes: null,
    format: null,
    status: null,
    synopsis: null,
  };
}

/** All-time popular IDs enriched with art in a single batched query. */
async function enrichClassics(ids: number[]): Promise<Anime[]> {
  try {
    const images = await getManyAnimeImages(ids);
    return images.map(normalizeImages).filter((a): a is Anime => a !== null);
  } catch {
    return [];
  }
}

const GENRE_ROW_TITLES: Record<string, string> = {
  Action: 'Action & Adventure',
  Adventure: 'Adventure Time',
  Comedy: 'Comedy Corner',
  Drama: 'Drama Spotlight',
  Fantasy: 'Fantasy Worlds',
  Romance: 'Romance',
  'Sci-Fi': 'Sci-Fi & Beyond',
  'Slice of Life': 'Slice of Life',
  Supernatural: 'Supernatural',
  Mystery: 'Mystery & Suspense',
  Sports: 'Sports',
  Horror: 'Horror',
  Music: 'Music & Idols',
  'Avant Garde': 'Avant Garde',
};

export function useHomeFeed() {
  const seasonQuery = useQuery({
    queryKey: ['season'],
    queryFn: getSeason,
    staleTime: 10 * 60 * 1000,
  });

  const bannersQuery = useQuery({
    queryKey: ['top-banners', 100],
    queryFn: () => getTopBanners(100),
    staleTime: 60 * 60 * 1000,
  });

  const classicIds = useMemo(
    () => Object.keys(bannersQuery.data ?? {}).slice(0, 16).map(Number),
    [bannersQuery.data]
  );

  const classicsQuery = useQuery({
    queryKey: ['classics', classicIds.join(',')],
    queryFn: () => enrichClassics(classicIds),
    enabled: classicIds.length > 0,
    staleTime: 60 * 60 * 1000,
  });

  const feed = useMemo(() => {
    const data = seasonQuery.data;
    if (!data) return null;
    const season = data.media
      .map((m) => normalizeSeason(m, data.seasonYear))
      .filter((a): a is Anime => a !== null);

    const hero = season.filter((a) => a.poster).slice(0, 6);
    const top10 = season.slice(0, 10);
    const top10Ids = new Set(top10.map((a) => a.malId));

    const acclaimed = [...season]
      .filter((a) => (a.score ?? 0) >= 78)
      .sort((a, b) => (b.score ?? 0) - (a.score ?? 0))
      .slice(0, 14);

    const genreCounts = new Map<string, number>();
    for (const a of season) {
      for (const g of a.genres) genreCounts.set(g, (genreCounts.get(g) ?? 0) + 1);
    }
    const topGenres = [...genreCounts.entries()]
      .filter(([g, n]) => n >= 5 && GENRE_ROW_TITLES[g])
      .sort((a, b) => b[1] - a[1])
      .slice(0, 3)
      .map(([g]) => g);
    const mosaicGenres = [...genreCounts.entries()]
      .filter(([, n]) => n >= 3)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 6)
      .map(([name, count]) => ({ name, count }));

    const airing = season.filter((a) => a.status === 'RELEASING').length;
    const scored = season.filter((a) => a.score);
    const avg = scored.length
      ? scored.reduce((sum, a) => sum + (a.score ?? 0), 0) / scored.length
      : null;

    const rows: HomeRow[] = [
      { key: 'top10', title: 'Top 10 This Season', tag: 'Ranked', items: top10, variant: 'ranked' },
      { key: 'lineup', title: 'New This Season', tag: `${data.season.charAt(0)}${data.season.slice(1).toLowerCase()} ${data.seasonYear}`, items: season.slice(0, 26) },
    ];
    if (acclaimed.length >= 4) {
      rows.push({ key: 'acclaimed', title: 'Critically Acclaimed', tag: '8.0+', items: acclaimed, variant: 'wide' });
    }
    const classics = (classicsQuery.data ?? []).filter((a) => !top10Ids.has(a.malId));
    if (classics.length >= 4) {
      rows.push({ key: 'classics', title: 'All-Time Favorites', items: classics });
    }
    for (const g of topGenres) {
      rows.push({
        key: `genre-${g}`,
        title: GENRE_ROW_TITLES[g],
        items: season.filter((a) => a.genres.includes(g)).slice(0, 16),
      });
    }
    return {
      hero,
      rows,
      seasonYear: data.seasonYear,
      season: data.season,
      genres: mosaicGenres,
      stats: {
        total: season.length,
        airing,
        avgScore: avg ? (avg / 10).toFixed(1) : null,
      },
    };
  }, [seasonQuery.data, classicsQuery.data]);

  const refetch = () => {
    seasonQuery.refetch();
    bannersQuery.refetch();
    if (classicIds.length) classicsQuery.refetch();
  };

  return {
    feed,
    isLoading: seasonQuery.isPending,
    isError: seasonQuery.isError,
    isRefetching: seasonQuery.isFetching && !seasonQuery.isPending,
    refetch,
  };
}