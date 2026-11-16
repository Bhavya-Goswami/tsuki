import { describe, expect, test } from 'bun:test';
import {
  ANILIST_GENRES,
  DEFAULT_SEARCH_FILTERS,
  activeFilterCount,
  buildSearchVariables,
  canSearch,
  hasActiveFilters,
  searchQuery,
  searchSortFor,
  toggleFacet,
  toggleGenre,
  type SearchFilters,
} from '../src/api/searchQuery';

const filters = (patch: Partial<SearchFilters>): SearchFilters => ({ ...DEFAULT_SEARCH_FILTERS, ...patch });

describe('searchSortFor', () => {
  test('keeps an explicit sort', () => {
    expect(searchSortFor(filters({ query: 'frieren', sort: 'SCORE_DESC' }))).toBe('SCORE_DESC');
  });

  test('falls back to popularity when there is no text to match', () => {
    // SEARCH_MATCH with an empty query returns arbitrary results.
    expect(searchSortFor(filters({ query: '   ' }))).toBe('POPULARITY_DESC');
    expect(searchSortFor(filters({ query: '', genres: ['Action'] }))).toBe('POPULARITY_DESC');
  });

  test('keeps best-match when there is a query', () => {
    expect(searchSortFor(filters({ query: 'frieren' }))).toBe('SEARCH_MATCH');
  });
});

describe('hasActiveFilters / activeFilterCount', () => {
  test('reports nothing for the defaults', () => {
    expect(hasActiveFilters(DEFAULT_SEARCH_FILTERS)).toBe(false);
    expect(activeFilterCount(DEFAULT_SEARCH_FILTERS)).toBe(0);
  });

  test('counts each facet and every chosen genre', () => {
    const active = filters({ genres: ['Action', 'Comedy'], year: 2024, format: 'TV' });
    expect(activeFilterCount(active)).toBe(4);
    expect(hasActiveFilters(active)).toBe(true);
  });

  test('treats a changed sort as an active filter but not a facet', () => {
    const sorted = filters({ sort: 'SCORE_DESC' });
    expect(hasActiveFilters(sorted)).toBe(true);
    expect(activeFilterCount(sorted)).toBe(0);
  });
});

describe('canSearch', () => {
  test('needs two characters of text on its own', () => {
    expect(canSearch(filters({ query: 'f' }))).toBe(false);
    expect(canSearch(filters({ query: 'fr' }))).toBe(true);
  });

  test('allows a filter-only browse with no text', () => {
    expect(canSearch(filters({ format: 'TV', year: 2024 }))).toBe(true);
  });

  test('allows browsing by sort alone', () => {
    expect(canSearch(filters({ sort: 'POPULARITY' }))).toBe(true);
  });
});

describe('buildSearchVariables', () => {
  test('omits everything unset so AniList receives no empty filters', () => {
    const vars = buildSearchVariables(DEFAULT_SEARCH_FILTERS);
    expect(vars).toEqual({ sort: ['POPULARITY_DESC'] });
  });

  test('trims the query and passes facets through', () => {
    const vars = buildSearchVariables(
      filters({ query: '  frieren ', genres: ['Fantasy'], year: 2023, format: 'TV', status: 'FINISHED' })
    );
    expect(vars).toEqual({
      search: 'frieren',
      genres: ['Fantasy'],
      year: 2023,
      format: 'TV',
      status: 'FINISHED',
      sort: ['SEARCH_MATCH'],
    });
  });

  test('drops duplicate and blank genres', () => {
    const vars = buildSearchVariables(filters({ genres: ['Action', 'Action', '  ', 'Comedy'] }));
    expect(vars.genres).toEqual(['Action', 'Comedy']);
  });

  test('drops a season that has no year to anchor it', () => {
    // AniList rejects season without seasonYear.
    expect(buildSearchVariables(filters({ season: 'FALL' })).season).toBeUndefined();
    expect(buildSearchVariables(filters({ season: 'FALL', year: 2020 })).season).toBe('FALL');
  });

  test('ignores a non-finite year', () => {
    expect(buildSearchVariables(filters({ year: Number.NaN })).year).toBeUndefined();
  });
});

describe('toggleGenre', () => {
  test('adds a genre that is not selected', () => {
    expect(toggleGenre(DEFAULT_SEARCH_FILTERS, 'Action').genres).toEqual(['Action']);
  });

  test('removes a genre that is already selected', () => {
    const once = toggleGenre(DEFAULT_SEARCH_FILTERS, 'Action');
    expect(toggleGenre(once, 'Action').genres).toEqual([]);
  });

  test('keeps other genres intact', () => {
    const two = toggleGenre(toggleGenre(DEFAULT_SEARCH_FILTERS, 'Action'), 'Drama');
    expect(toggleGenre(two, 'Action').genres).toEqual(['Drama']);
  });
});

describe('toggleFacet', () => {
  test('selects then clears a single-value facet', () => {
    expect(toggleFacet(null, 'TV')).toBe('TV');
    expect(toggleFacet('TV', 'TV')).toBeNull();
    expect(toggleFacet('TV', 'MOVIE')).toBe('MOVIE');
  });
});

describe('searchQuery', () => {
  test('declares every variable it references', () => {
    const query = searchQuery('idMal');
    for (const variable of ['$search', '$genres', '$year', '$season', '$format', '$status', '$sort']) {
      expect(query).toContain(variable);
    }
    expect(query).toContain('type: ANIME');
    expect(query).toContain('isAdult: false');
  });

  test('injects the shared card fields', () => {
    expect(searchQuery('idMal coverImage { large }')).toContain('idMal coverImage { large }');
  });
});

describe('ANILIST_GENRES', () => {
  test('is a non-empty list of unique, trimmed names', () => {
    expect(ANILIST_GENRES.length).toBeGreaterThan(10);
    expect(new Set(ANILIST_GENRES).size).toBe(ANILIST_GENRES.length);
    for (const genre of ANILIST_GENRES) expect(genre).toBe(genre.trim());
  });
});
