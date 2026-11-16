/**
 * AniList search filters, kept out of the screen so the vocabulary (which ids
 * are valid, when a filter must be dropped) is testable without a renderer.
 */

export const ANILIST_GENRES = [
  'Action',
  'Adventure',
  'Comedy',
  'Drama',
  'Ecchi',
  'Fantasy',
  'Horror',
  'Mahou Shoujo',
  'Mecha',
  'Music',
  'Mystery',
  'Psychological',
  'Romance',
  'Sci-Fi',
  'Slice of Life',
  'Sports',
  'Supernatural',
  'Thriller',
] as const;

export const SEARCH_FORMATS = ['TV', 'MOVIE', 'OVA', 'ONA', 'SPECIAL'] as const;
export const SEARCH_STATUSES = ['RELEASING', 'FINISHED', 'NOT_YET_RELEASED'] as const;
export const SEARCH_SEASONS = ['WINTER', 'SPRING', 'SUMMER', 'FALL'] as const;
// AniList's bare keys sort ASCENDING (SCORE gives the worst-rated titles), so
// the descending variants are the ones users actually expect.
export const SEARCH_SORTS = ['SEARCH_MATCH', 'POPULARITY_DESC', 'SCORE_DESC', 'START_DATE_DESC'] as const;

export type SearchFormat = (typeof SEARCH_FORMATS)[number];
export type SearchStatus = (typeof SEARCH_STATUSES)[number];
export type SearchSeason = (typeof SEARCH_SEASONS)[number];
export type SearchSort = (typeof SEARCH_SORTS)[number];

export interface SearchFilters {
  query: string;
  genres: string[];
  year: number | null;
  season: SearchSeason | null;
  format: SearchFormat | null;
  status: SearchStatus | null;
  sort: SearchSort;
}

export const DEFAULT_SEARCH_FILTERS: SearchFilters = {
  query: '',
  genres: [],
  year: null,
  season: null,
  format: null,
  status: null,
  sort: 'SEARCH_MATCH',
};

/** Sort keys whose behaviour depends on there being text to match against. */
export function searchSortFor(filters: SearchFilters): SearchSort {
  const hasText = filters.query.trim().length > 0;
  // SEARCH_MATCH without a query returns arbitrary noise, so fall back.
  if (!hasText && filters.sort === 'SEARCH_MATCH') return 'POPULARITY_DESC';
  return filters.sort;
}

export function hasActiveFilters(filters: SearchFilters): boolean {
  return (
    filters.genres.length > 0 ||
    filters.year != null ||
    filters.season != null ||
    filters.format != null ||
    filters.status != null ||
    filters.sort !== DEFAULT_SEARCH_FILTERS.sort
  );
}

/** Count of chosen facets, ignoring the sort key, for the button badge. */
export function activeFilterCount(filters: SearchFilters): number {
  return (
    filters.genres.length +
    (filters.year != null ? 1 : 0) +
    (filters.season != null ? 1 : 0) +
    (filters.format != null ? 1 : 0) +
    (filters.status != null ? 1 : 0)
  );
}

/**
 * Two characters of text is the floor for a text search, but a filter-only
 * browse (e.g. TV + 2024 + Comedy) is perfectly valid on its own.
 */
export function canSearch(filters: SearchFilters): boolean {
  return filters.query.trim().length >= 2 || hasActiveFilters(filters);
}

export function buildSearchVariables(filters: SearchFilters): Record<string, unknown> {
  const variables: Record<string, unknown> = {};
  const query = filters.query.trim();
  if (query) variables.search = query;

  const genres = [...new Set(filters.genres.map((g) => g.trim()).filter(Boolean))];
  if (genres.length) variables.genres = genres;

  const year = typeof filters.year === 'number' && Number.isFinite(filters.year) ? filters.year : null;
  if (year != null) variables.year = year;

  // AniList rejects a season without a seasonYear, so the year gates it.
  if (filters.season && year != null) variables.season = filters.season;

  if (filters.format) variables.format = filters.format;
  if (filters.status) variables.status = filters.status;
  variables.sort = [searchSortFor(filters)];

  return variables;
}

/** Same filter shape with one facet toggled off, used by the chip rows. */
export function toggleGenre(filters: SearchFilters, genre: string): SearchFilters {
  const genres = filters.genres.includes(genre)
    ? filters.genres.filter((g) => g !== genre)
    : [...filters.genres, genre];
  return { ...filters, genres };
}

/** A selected chip that is tapped again clears the facet. */
export function toggleFacet<T extends string>(current: T | null, next: T): T | null {
  return current === next ? null : next;
}

/** Selection set is injected so the search results keep sharing the card fields. */
export function searchQuery(cardFields: string): string {
  return `query Search(
  $page: Int
  $perPage: Int
  $search: String
  $genres: [String]
  $year: Int
  $season: MediaSeason
  $format: MediaFormat
  $status: MediaStatus
  $sort: [MediaSort]
) {
  Page(page: $page, perPage: $perPage) {
    media(
      search: $search
      genre_in: $genres
      seasonYear: $year
      season: $season
      format: $format
      status: $status
      sort: $sort
      type: ANIME
      isAdult: false
    ) {
      id
      ${cardFields}
    }
  }
}`;
}
