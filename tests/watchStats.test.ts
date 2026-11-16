import { describe, expect, test } from 'bun:test';
import { computeWatchStats, formatDuration } from '../src/stats/watchStats';
import type { AnimeMeta } from '../src/store/animeMeta';

const meta = (patch: Partial<AnimeMeta> & { malId: number }): AnimeMeta => ({
  title: `Title ${patch.malId}`,
  poster: null,
  genres: [],
  episodes: null,
  ...patch,
});

describe('computeWatchStats', () => {
  test('returns zeroes for an empty library', () => {
    const stats = computeWatchStats({ watched: {}, positions: {}, meta: {} });
    expect(stats).toMatchObject({ episodes: 0, series: 0, completedSeries: 0, minutes: 0 });
    expect(stats.genres).toEqual([]);
    expect(stats.topSeries).toEqual([]);
  });

  test('counts episodes and series, ignoring duplicates and junk ids', () => {
    const stats = computeWatchStats({
      watched: { 1: [1, 2, 2, 3], 2: [1], 3: [], abc: [1] } as never,
      positions: {},
      meta: {},
    });
    expect(stats.episodes).toBe(4);
    expect(stats.series).toBe(2);
  });

  test('uses the duration the player actually reported', () => {
    const stats = computeWatchStats({
      watched: { 1: [1] },
      positions: { '1:1': { time: 200, duration: 1440 } },
      meta: { 1: meta({ malId: 1 }) },
    });
    expect(stats.minutes).toBe(24);
  });

  test('falls back to the title median for episodes without a position', () => {
    // One observed 30-minute episode, three watched: all three count as 30.
    const stats = computeWatchStats({
      watched: { 1: [1, 2, 3] },
      positions: { '1:1': { time: 100, duration: 1800 } },
      meta: { 1: meta({ malId: 1 }) },
    });
    expect(stats.minutes).toBe(90);
  });

  test('falls back to a default episode length when nothing is known', () => {
    const stats = computeWatchStats({ watched: { 9: [1, 2] }, positions: {}, meta: {} });
    expect(stats.minutes).toBe(48);
  });

  test('counts a series as completed only when the total is known', () => {
    const stats = computeWatchStats({
      watched: { 1: [1, 2, 3], 2: [1, 2, 3] },
      positions: {},
      meta: { 1: meta({ malId: 1, episodes: 3 }), 2: meta({ malId: 2, episodes: null }) },
    });
    expect(stats.completedSeries).toBe(1);
  });

  test('splits episodes across genres with a share of the total', () => {
    const stats = computeWatchStats({
      watched: { 1: [1, 2, 3], 2: [1] },
      positions: {},
      meta: {
        1: meta({ malId: 1, genres: ['Action', 'Adventure'] }),
        2: meta({ malId: 2, genres: ['Action'] }),
      },
    });
    const action = stats.genres.find((g) => g.genre === 'Action');
    const adventure = stats.genres.find((g) => g.genre === 'Adventure');
    expect(action).toMatchObject({ episodes: 4, share: 1 });
    expect(adventure).toMatchObject({ episodes: 3, share: 0.75 });
  });

  test('orders genres by episode count', () => {
    const stats = computeWatchStats({
      watched: { 1: [1, 2], 2: [1] },
      positions: {},
      meta: {
        1: meta({ malId: 1, genres: ['Drama', 'Comedy'] }),
        2: meta({ malId: 2, genres: ['Drama'] }),
      },
    });
    expect(stats.genres.map((g) => g.genre)).toEqual(['Drama', 'Comedy']);
  });

  test('ranks the top series and caps the list at five', () => {
    const watched: Record<number, number[]> = {};
    for (let id = 1; id <= 7; id++) watched[id] = Array.from({ length: id }, (_, i) => i + 1);
    const stats = computeWatchStats({ watched, positions: {}, meta: {} });
    expect(stats.topSeries).toHaveLength(5);
    expect(stats.topSeries.map((s) => s.episodes)).toEqual([7, 6, 5, 4, 3]);
    expect(stats.topSeries[0].malId).toBe(7);
  });

  test('names untitled entries by id instead of rendering blank rows', () => {
    const stats = computeWatchStats({ watched: { 42: [1] }, positions: {}, meta: {} });
    expect(stats.topSeries[0].title).toBe('Anime 42');
  });
});

describe('formatDuration', () => {
  test('renders minutes under an hour', () => {
    expect(formatDuration(48)).toBe('48m');
  });

  test('renders whole hours without a minute part', () => {
    expect(formatDuration(60)).toBe('1h');
    expect(formatDuration(120)).toBe('2h');
  });

  test('renders hours and minutes together', () => {
    expect(formatDuration(192)).toBe('3h 12m');
    expect(formatDuration(125)).toBe('2h 5m');
  });

  test('treats empty and invalid input as zero', () => {
    expect(formatDuration(0)).toBe('0m');
    expect(formatDuration(-5)).toBe('0m');
    expect(formatDuration(Number.NaN)).toBe('0m');
  });
});
