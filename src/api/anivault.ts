import {
  cleanEpisodeTitle,
  episodeNumber,
  fetchImages,
  fetchImagesBatch,
  fetchSearch,
  fetchSearchFiltered,
  fetchSeason,
  fetchTopBanners,
  getFranchise,
  getMedia,
  getMediaEpisodes,
  mapCharacters,
  mapExternal,
  mapInfo,
  mapRecommendations,
  mapStreaming,
  ping,
} from './anilist';
import { ApiError } from './http';
import {
  getMalEnrichment,
  getMalEpisodeChunk,
  getMalEpisodeTotal,
  peekEpisodeChunk,
} from './mal';
import { DEFAULT_SEARCH_FILTERS, type SearchFilters } from './searchQuery';
import type {
  AnimeImages,
  AnimeInfo,
  AniListEpisode,
  Character,
  EpisodeMeta,
  HealthResponse,
  MalEpisode,
  NamedLink,
  Recommendation,
  SearchResponse,
  SeasonResponse,
  Themes,
} from './types';

/** Direct-to-source data facade: AniList GraphQL core + optional MAL enrichment. No companion server. */

export function getSeason(): Promise<SeasonResponse> {
  return fetchSeason();
}

export function getSeriesTimeline(malId: number) {
  return getFranchise(malId);
}

export function getTopBanners(limit = 100): Promise<Record<string, string>> {
  return fetchTopBanners(limit);
}

export function getAnimeImages(malId: number): Promise<AnimeImages | null> {
  return fetchImages(malId);
}

export function getManyAnimeImages(ids: number[]): Promise<AnimeImages[]> {
  return fetchImagesBatch(ids);
}

export async function searchAnime(q: string, filters?: Partial<SearchFilters>): Promise<SearchResponse> {
  const merged: SearchFilters = { ...DEFAULT_SEARCH_FILTERS, ...filters, query: q };
  const results = filters ? await fetchSearchFiltered(merged) : await fetchSearch(q);
  return { query: q, count: results.length, source: 'AniList', results };
}

export async function getHealth(): Promise<HealthResponse> {
  const ok = await ping();
  return {
    status: ok ? 'ok' : 'error',
    meta: { version: 'direct', sources: ['AniList', 'MyAnimeList'] },
    timestamp: new Date().toISOString(),
  };
}

/** AniList only — resolves in one round trip so the detail page can paint immediately. */
export async function getAnimeInfoFast(malId: number): Promise<AnimeInfo> {
  return mapInfo(await getMedia(malId));
}

export async function getAnimeInfo(malId: number): Promise<AnimeInfo> {
  const base = await getAnimeInfoFast(malId);
  const mal = await getMalEnrichment(malId).catch(() => null);
  if (!mal) return base;
  const extra = Object.fromEntries(Object.entries(mal.info).filter(([, v]) => v != null));
  return { ...base, ...extra };
}

/** Browsers CORS-block MAL; after the first network failure we stop retrying it this session. */
let malEpisodesBlocked = false;

export async function getMalEpisodes(malId: number, page = 1): Promise<MalEpisode[]> {
  if (!malEpisodesBlocked) {
    try {
      const rows = await getMalEpisodeChunk(malId, page);
      return rows.map((r) => ({
        title: r.title,
        titleJapanese: null,
        aired: r.aired,
        filler: r.filler,
        recap: r.recap,
        url: `https://myanimelist.net/anime/${malId}/episode/${r.num}`,
      }));
    } catch (e) {
      if (!(e instanceof ApiError)) malEpisodesBlocked = true;
    }
  }
  const media = await getMedia(malId).catch(() => null);
  if (media?.status === 'NOT_YET_RELEASED') return [];
  const thumbs = await getMediaEpisodes(malId).catch(() => []);
  const byNum = new Map(thumbs.map((t, i) => [episodeNumber(t.title, i), t]));
  const total = media?.episodes ?? null;
  const start = (page - 1) * 100;
  const count = total != null ? Math.max(0, Math.min(100, total - start)) : 100;
  return Array.from({ length: count }, (_, i) => ({
    title: cleanEpisodeTitle(byNum.get(start + i + 1)?.title ?? null),
    titleJapanese: null,
    aired: null,
    filler: null,
    recap: null,
    url: null,
  }));
}

export async function getEpisodeTotal(malId: number): Promise<number | null> {
  if (malEpisodesBlocked) return null;
  try {
    return await getMalEpisodeTotal(malId);
  } catch (e) {
    if (!(e instanceof ApiError)) malEpisodesBlocked = true;
    return null;
  }
}

export async function getAnilistEpisodes(malId: number): Promise<{ malId: number; episodes: AniListEpisode[] }> {
  return { malId, episodes: await getMediaEpisodes(malId) };
}

export async function getEpisodeMeta(malId: number, ep: number): Promise<EpisodeMeta> {
  const thumbs = await getMediaEpisodes(malId).catch(() => []);
  const hit = thumbs.find((e, i) => episodeNumber(e.title, i) === ep);
  const row = peekEpisodeChunk(malId, Math.ceil(ep / 100))?.find((r) => r.num === ep);
  return {
    episode: ep,
    title: row?.title ?? cleanEpisodeTitle(hit?.title ?? null),
    titleJapanese: null,
    aired: row?.aired ?? null,
    filler: row?.filler ?? null,
    recap: row?.recap ?? null,
    thumbnail: hit?.thumbnail ?? null,
  };
}

export async function getCharacters(malId: number): Promise<Character[]> {
  return mapCharacters(await getMedia(malId));
}

export async function getThemes(malId: number): Promise<Themes> {
  const mal = await getMalEnrichment(malId).catch(() => null);
  return mal?.themes ?? { opening: null, ending: null };
}

export async function getRecommendations(malId: number): Promise<Recommendation[]> {
  return mapRecommendations(await getMedia(malId));
}

export async function getExternalLinks(malId: number): Promise<NamedLink[]> {
  return mapExternal(await getMedia(malId));
}

export async function getStreamingLinks(malId: number): Promise<NamedLink[]> {
  return mapStreaming(await getMedia(malId));
}