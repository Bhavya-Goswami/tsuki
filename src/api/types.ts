export interface SeasonAnime {
  idMal: number | null;
  title: { romaji: string | null; english: string | null; native: string | null };
  description: string | null;
  bannerImage: string | null;
  coverImage: { large: string | null; extraLarge: string | null };
  genres: string[];
  episodes: number | null;
  averageScore: number | null;
  format: string | null;
  status: string | null;
  season: string | null;
  seasonYear: number | null;
  startDate: { year: number | null; month: number | null; day: number | null } | null;
}

export interface SeasonResponse {
  season: string;
  seasonYear: number;
  media: SeasonAnime[];
}

export interface AnimeImages {
  idMal: number;
  title: string | null;
  poster: string | null;
  posterOriginal: string | null;
  cover: string | null;
  coverOriginal: string | null;
}

export interface SearchResult {
  id: number;
  malId: number | null;
  title: string;
  titleEnglish: string | null;
  titleRomaji: string | null;
  titleNative: string | null;
  coverImage: string | null;
  episodes: number | null;
  status: string | null;
  format: string | null;
  season: string | null;
  seasonYear: number | null;
  startYear: number | null;
}

export interface SearchResponse {
  query: string;
  count: number;
  source: string;
  results: SearchResult[];
}

export interface HealthResponse {
  status: string;
  meta?: { version?: string; sources?: string[] };
  timestamp?: string;
}

/** Normalized card model used across the UI. */
export interface Anime {
  malId: number;
  anilistId?: number;
  title: string;
  titleEnglish?: string | null;
  titleRomaji?: string | null;
  titleJapanese?: string | null;
  poster: string | null;
  banner: string | null;
  score: number | null;
  genres: string[];
  episodes: number | null;
  format: string | null;
  status: string | null;
  synopsis: string | null;
  season?: string | null;
  seasonYear?: number | null;
  startYear?: number | null;
}

export interface SeriesEntry {
  malId: number;
  anilistId: number;
  title: string;
  titleEnglish: string | null;
  titleRomaji: string | null;
  titleJapanese: string | null;
  poster: string | null;
  episodes: number | null;
  format: string | null;
  status: string | null;
  season: string | null;
  seasonYear: number | null;
  startDate: { year: number | null; month: number | null; day: number | null } | null;
}

/** Combined MAL/AniList metadata from `/api/anime?malId=`. Score is MAL 0–10. */
export interface AnimeInfo {
  malId: number;
  title: string | null;
  titleEnglish: string | null;
  titleJapanese: string | null;
  synopsis: string | null;
  type: string | null;
  episodes: number | null;
  status: string | null;
  aired: string | null;
  premiered: string | null;
  season: string | null;
  seasonYear: number | null;
  duration: string | null;
  rating: string | null;
  score: number | null;
  scoredBy: number | null;
  rank: number | null;
  popularity: number | null;
  members: number | null;
  genres: string[] | null;
  studios: string[] | null;
  source: string | null;
  streamingPlatforms: NamedLink[] | null;
  poster: string | null;
  cover: string | null;
  logo: string | null;
}

export interface MalEpisode {
  title: string | null;
  titleJapanese: string | null;
  aired: string | null;
  filler: boolean | null;
  recap: boolean | null;
  url: string | null;
}

export interface AniListEpisode {
  title: string | null;
  thumbnail: string | null;
  url: string | null;
  site: string | null;
}

export interface EpisodeMeta {
  episode: number;
  title: string | null;
  titleJapanese: string | null;
  aired: string | null;
  filler: boolean | null;
  recap: boolean | null;
  thumbnail: string | null;
}

export interface VoiceActor {
  peopleId: number;
  name: string | null;
  url: string | null;
  image: string | null;
  language: string | null;
}

export interface Character {
  characterId: number;
  name: string | null;
  url: string | null;
  image: string | null;
  role: string | null;
  voiceActors: VoiceActor[] | null;
}

export interface Theme {
  number: number | null;
  title: string | null;
  artist: string | null;
  episodes: string | null;
  spotifyUrl: string | null;
}

export interface Themes {
  opening: Theme[] | null;
  ending: Theme[] | null;
}

export interface Recommendation {
  animeId: number;
  title: string | null;
  image: string | null;
  votes: number | null;
}

export interface NamedLink {
  name: string | null;
  url: string | null;
}