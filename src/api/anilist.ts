import { ApiError, fetchJson } from './http';
import {
  DEFAULT_SEARCH_FILTERS,
  buildSearchVariables,
  searchQuery,
  type SearchFilters,
} from './searchQuery';
import type {
  AnimeImages,
  AnimeInfo,
  AniListEpisode,
  Character,
  NamedLink,
  Recommendation,
  SearchResult,
  SeasonAnime,
} from './types';
import { stripHtml } from '../utils/text';

const ENDPOINT = 'https://graphql.anilist.co';
const CACHE_TTL = 10 * 60 * 1000;

async function gql<T>(query: string, variables?: Record<string, unknown>): Promise<T> {
  const json = await fetchJson<{ data?: T; errors?: { message: string }[] }>(ENDPOINT, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({ query, variables }),
    timeoutMs: 20000,
  });
  if (json.errors?.length) throw new ApiError(json.errors[0].message);
  if (!json.data) throw new ApiError('Empty AniList response');
  return json.data;
}

export async function ping(): Promise<boolean> {
  try {
    await gql<{ Page: { media: { id: number }[] } }>(
      'query Ping { Page(page: 1, perPage: 1) { media(type: ANIME) { id } } }',
      undefined
    );
    return true;
  } catch {
    return false;
  }
}

export function currentSeason(): { season: string; seasonYear: number } {
  const now = new Date();
  const m = now.getMonth() + 1;
  const season = m <= 2 || m === 12 ? 'WINTER' : m <= 5 ? 'SPRING' : m <= 8 ? 'SUMMER' : 'FALL';
  return { season, seasonYear: m === 12 ? now.getFullYear() + 1 : now.getFullYear() };
}

const CARD_FIELDS = `
  idMal
  title { romaji english }
  description(asHtml: true)
  bannerImage
  coverImage { large extraLarge }
  genres
  episodes
  averageScore
  format
  status
`;

interface RawCard {
  idMal: number | null;
  title: { romaji: string | null; english: string | null };
  description: string | null;
  bannerImage: string | null;
  coverImage: { large: string | null; extraLarge: string | null };
  genres: string[];
  episodes: number | null;
  averageScore: number | null;
  format: string | null;
  status: string | null;
}

export async function fetchSeason(): Promise<{ season: string; seasonYear: number; media: SeasonAnime[] }> {
  const { season, seasonYear } = currentSeason();
  const data = await gql<{ Page: { media: RawCard[] } }>(
    `query Season($season: MediaSeason, $year: Int) {
      Page(page: 1, perPage: 50) {
        media(season: $season, seasonYear: $year, type: ANIME, sort: POPULARITY_DESC, isAdult: false) {
          ${CARD_FIELDS}
        }
      }
    }`,
    { season, year: seasonYear }
  );
  return { season, seasonYear, media: data.Page.media };
}

export async function fetchTopBanners(limit: number): Promise<Record<string, string>> {
  const data = await gql<{ Page: { media: { idMal: number | null; bannerImage: string | null }[] } }>(
    `query Top($perPage: Int) {
      Page(page: 1, perPage: $perPage) {
        media(type: ANIME, sort: SCORE_DESC, isAdult: false) { idMal bannerImage }
      }
    }`,
    { perPage: limit }
  );
  const out: Record<string, string> = {};
  for (const m of data.Page.media) if (m.idMal && m.bannerImage) out[String(m.idMal)] = m.bannerImage;
  return out;
}

/** Text-only search kept for callers that do not surface filters. */
export function fetchSearch(q: string): Promise<SearchResult[]> {
  return fetchSearchFiltered({ ...DEFAULT_SEARCH_FILTERS, query: q });
}

export async function fetchSearchFiltered(filters: SearchFilters): Promise<SearchResult[]> {
  const data = await gql<{
    Page: { media: (RawCard & { id: number })[] };
  }>(searchQuery(CARD_FIELDS), {
    page: 1,
    perPage: 30,
    ...buildSearchVariables(filters),
  });
  return data.Page.media
    .filter((m) => m.idMal)
    .map((m) => ({
      id: m.id,
      malId: m.idMal,
      title: m.title.english || m.title.romaji || 'Unknown title',
      coverImage: m.coverImage.extraLarge || m.coverImage.large,
      episodes: m.episodes,
      status: m.status,
      format: m.format,
    }));
}

interface RawMedia extends RawCard {
  id: number;
  title: { romaji: string | null; english: string | null; native: string | null };
  duration: number | null;
  meanScore: number | null;
  popularity: number | null;
  season: string | null;
  seasonYear: number | null;
  startDate: { year: number | null; month: number | null; day: number | null };
  endDate: { year: number | null; month: number | null; day: number | null };
  studios: { nodes: { name: string }[] };
  rankings: { rank: number; type: string; year: number | null; season: string | null }[];
  characters: {
    edges: {
      role: string;
      node: { id: number; name: { full: string | null }; image: { large: string | null }; siteUrl: string | null };
      voiceActors: { id: number; name: { full: string | null }; image: { large: string | null }; siteUrl: string | null; language: string | null }[];
    }[];
  };
  recommendations: {
    nodes: { rating: number | null; mediaRecommendation: { idMal: number | null; title: { romaji: string | null; english: string | null }; coverImage: { large: string | null } } | null }[];
  };
  externalLinks: { site: string; url: string }[];
}

const MEDIA_QUERY = `query Media($idMal: Int) {
  Media(idMal: $idMal, type: ANIME) {
    id
    ${CARD_FIELDS}
    title { romaji english native }
    duration
    meanScore
    popularity
    season
    seasonYear
    startDate { year month day }
    endDate { year month day }
    studios(isMain: true) { nodes { name } }
    rankings { rank type year season }
    characters(page: 1, perPage: 25, sort: [ROLE, FAVOURITES_DESC]) {
      edges {
        role
        node { id name { full } image { large } siteUrl }
        voiceActors(language: JAPANESE) { id name { full } image { large } siteUrl language }
      }
    }
    recommendations(page: 1, perPage: 12, sort: RATING_DESC) {
      nodes { rating mediaRecommendation { idMal title { romaji english } coverImage { large } } }
    }
    externalLinks { site url }
  }
}`;

const mediaCache = new Map<number, { at: number; promise: Promise<RawMedia> }>();

export function getMedia(malId: number): Promise<RawMedia> {
  const hit = mediaCache.get(malId);
  if (hit && Date.now() - hit.at < CACHE_TTL) return hit.promise;
  const promise = gql<{ Media: RawMedia | null }>(MEDIA_QUERY, { idMal: malId }).then((d) => {
    if (!d.Media) throw new ApiError('Title not found on AniList', 404);
    return d.Media;
  });
  promise.catch(() => mediaCache.delete(malId));
  mediaCache.set(malId, { at: Date.now(), promise });
  return promise;
}

export async function fetchImages(malId: number): Promise<AnimeImages | null> {
  const m = await getMedia(malId);
  return mapImages(m);
}

export async function fetchImagesBatch(ids: number[]): Promise<AnimeImages[]> {
  if (!ids.length) return [];
  const data = await gql<{ Page: { media: (RawCard & { id: number })[] } }>(
    `query Batch($ids: [Int]) {
      Page(page: 1, perPage: 50) {
        media(idMal_in: $ids, type: ANIME) {
          id
          idMal
          title { romaji english }
          coverImage { large extraLarge }
          bannerImage
        }
      }
    }`,
    { ids }
  );
  return data.Page.media
    .filter((m) => m.idMal)
    .map((m) => mapImages(m as RawMedia))
    .filter((a): a is AnimeImages => a !== null);
}

function mapImages(m: RawMedia | (RawCard & { id: number })): AnimeImages | null {
  const title = m.title.english || m.title.romaji;
  const poster = m.coverImage.extraLarge || m.coverImage.large;
  if (!m.idMal || !title || !poster) return null;
  return {
    idMal: m.idMal,
    title,
    poster,
    posterOriginal: poster,
    cover: m.bannerImage,
    coverOriginal: m.bannerImage,
  };
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const MAL_STATUS: Record<string, string> = {
  RELEASING: 'Currently Airing',
  FINISHED: 'Finished Airing',
  NOT_YET_RELEASED: 'Not yet aired',
  CANCELLED: 'Cancelled',
};
const MAL_FORMAT: Record<string, string> = {
  TV: 'TV',
  TV_SHORT: 'TV',
  MOVIE: 'Movie',
  SPECIAL: 'Special',
  OVA: 'OVA',
  ONA: 'ONA',
  MUSIC: 'Music',
};
const STREAMING_SITES = new Set([
  'Crunchyroll', 'Netflix', 'Hulu', 'HIDIVE', 'Amazon Prime Video', 'Disney Plus',
  'Funimation', 'VRV', 'Bilibili', 'Bilibili TV', 'Wakanim', 'ADN', 'AnimeLab',
  'Muse Asia', 'Ani-One Asia', 'YouTube',
]);

function fmtDate(d: { year: number | null; month: number | null; day: number | null }): string | null {
  if (!d.year) return null;
  const md = d.month ? `${MONTHS[d.month - 1]}${d.day ? ` ${d.day},` : ''}` : '';
  return `${md} ${d.year}`.trim();
}

export function mapInfo(m: RawMedia): AnimeInfo {
  const start = fmtDate(m.startDate);
  const end = fmtDate(m.endDate);
  const aired = start ? (m.status === 'RELEASING' ? `${start} to ?` : end ? `${start} to ${end}` : start) : null;
  const seasonName = m.season ? m.season.charAt(0) + m.season.slice(1).toLowerCase() : null;
  return {
    malId: m.idMal as number,
    title: m.title.romaji,
    titleEnglish: m.title.english,
    titleJapanese: m.title.native,
    synopsis: stripHtml(m.description),
    type: m.format ? (MAL_FORMAT[m.format] ?? m.format) : null,
    episodes: m.episodes,
    status: m.status ? (MAL_STATUS[m.status] ?? null) : null,
    aired,
    premiered: seasonName && m.seasonYear ? `${seasonName} ${m.seasonYear}` : null,
    duration: m.duration ? `${m.duration} min. per ep.` : null,
    rating: null,
    score: m.meanScore ? m.meanScore / 10 : null,
    scoredBy: null,
    rank: m.rankings?.find((r) => r.type === 'RANKED' && !r.year && !r.season)?.rank ?? null,
    popularity: null,
    members: null,
    genres: m.genres ?? [],
    studios: m.studios?.nodes.map((s) => s.name) ?? [],
    source: null,
    streamingPlatforms: (m.externalLinks ?? []).filter((l) => STREAMING_SITES.has(l.site)).map((l) => ({ name: l.site, url: l.url })),
    poster: m.coverImage.extraLarge || m.coverImage.large,
    cover: m.bannerImage,
    logo: null,
  };
}

export function mapCharacters(m: RawMedia): Character[] {
  return (m.characters?.edges ?? []).map((e) => ({
    characterId: e.node.id,
    name: e.node.name.full,
    url: e.node.siteUrl,
    image: e.node.image.large,
    role: e.role === 'MAIN' ? 'Main' : e.role === 'SUPPORTING' ? 'Supporting' : null,
    voiceActors: (e.voiceActors ?? []).map((v) => ({
      peopleId: v.id,
      name: v.name.full,
      url: v.siteUrl,
      image: v.image.large,
      language: v.language,
    })),
  }));
}

export function mapRecommendations(m: RawMedia): Recommendation[] {
  return (m.recommendations?.nodes ?? [])
    .filter((n) => n.mediaRecommendation?.idMal)
    .map((n) => ({
      animeId: n.mediaRecommendation!.idMal as number,
      title: n.mediaRecommendation!.title.english || n.mediaRecommendation!.title.romaji,
      image: n.mediaRecommendation!.coverImage.large,
      votes: n.rating,
    }));
}

export function episodeNumber(title: string | null, index: number): number {
  return Number(title?.match(/^Episode\s+(\d+)/i)?.[1] ?? index + 1);
}

export function cleanEpisodeTitle(title: string | null): string | null {
  if (!title) return null;
  const cleaned = title.replace(/^Episode\s+\d+\s*[-–:]?\s*/i, '').trim();
  return cleaned || null;
}

export function mapEpisodes(list: AniListEpisode[]): AniListEpisode[] {
  const byNum = new Map<number, AniListEpisode>();
  list.forEach((e, i) => {
    const n = episodeNumber(e.title, i);
    if (!byNum.has(n)) byNum.set(n, e);
  });
  return [...byNum.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([, e]) => ({ title: e.title, thumbnail: e.thumbnail, url: null, site: null }));
}

const EPISODES_QUERY = `query Eps($idMal: Int) {
  Media(idMal: $idMal, type: ANIME) { streamingEpisodes { title thumbnail } }
}`;

const epsCache = new Map<number, { at: number; promise: Promise<AniListEpisode[]> }>();

export function getMediaEpisodes(malId: number): Promise<AniListEpisode[]> {
  const hit = epsCache.get(malId);
  if (hit && Date.now() - hit.at < CACHE_TTL) return hit.promise;
  const promise = gql<{ Media: { streamingEpisodes: AniListEpisode[] } | null }>(EPISODES_QUERY, { idMal: malId }).then(
    (d) => mapEpisodes(d.Media?.streamingEpisodes ?? [])
  );
  promise.catch(() => epsCache.delete(malId));
  epsCache.set(malId, { at: Date.now(), promise });
  return promise;
}

export function mapExternal(m: RawMedia): NamedLink[] {
  return (m.externalLinks ?? []).map((l) => ({ name: l.site, url: l.url }));
}

export function mapStreaming(m: RawMedia): NamedLink[] {
  return (m.externalLinks ?? []).filter((l) => STREAMING_SITES.has(l.site)).map((l) => ({ name: l.site, url: l.url }));
}