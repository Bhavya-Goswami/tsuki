import { beforeEach, describe, expect, mock, test } from 'bun:test';

const storage = new Map<string, string>();
const writes: string[] = [];

mock.module('@react-native-async-storage/async-storage', () => ({
  default: {
    getItem: async (key: string) => storage.get(key) ?? null,
    setItem: async (key: string, value: string) => {
      storage.set(key, value);
      writes.push(value);
    },
    removeItem: async (key: string) => {
      storage.delete(key);
    },
  },
}));

// Imported after the mock so the store binds to the fake AsyncStorage.
const {
  clearAllPositions,
  clearPosition,
  continueEpisode,
  continueWatching,
  flushPositions,
  getPosition,
  loadPositions,
  resumeAt,
  savePosition,
} = await import('../src/store/positions');

/** MIN_RESUME is 20s and END_MARGIN is 45s inside the store. */
const MIN_RESUME = 20;
const END_MARGIN = 45;
const DURATION = 1440;

const settle = () => new Promise((r) => setTimeout(r, 2));

describe('loadPositions', () => {
  // Must run first: the store latches `ready` after the initial read.
  test('restores positions written by a previous session', async () => {
    storage.set(
      'tsuki:positions:v1',
      JSON.stringify({ '20:3': { time: 300, duration: DURATION, at: 1, title: 'Naruto', poster: 'p.jpg' } })
    );
    await loadPositions();
    expect(getPosition(20, 3)).toMatchObject({ time: 300, title: 'Naruto', poster: 'p.jpg' });
  });
});

describe('resumeAt', () => {
  beforeEach(() => {
    clearAllPositions();
  });

  test('returns 0 when nothing is stored', () => {
    expect(resumeAt(1, 1)).toBe(0);
  });

  test('resumes a normal mid-episode position', () => {
    savePosition(1, 1, 300, DURATION);
    expect(resumeAt(1, 1)).toBe(300);
  });

  test('ignores an episode that barely started', () => {
    savePosition(1, 1, MIN_RESUME - 1, DURATION);
    expect(resumeAt(1, 1)).toBe(0);
  });

  test('resumes at exactly the minimum threshold', () => {
    savePosition(1, 1, MIN_RESUME, DURATION);
    expect(resumeAt(1, 1)).toBe(MIN_RESUME);
  });

  test('ignores an episode already watched to the credits', () => {
    savePosition(1, 1, DURATION - END_MARGIN + 1, DURATION);
    expect(resumeAt(1, 1)).toBe(0);
  });

  test('resumes right up to the end margin', () => {
    savePosition(1, 1, DURATION - END_MARGIN, DURATION);
    expect(resumeAt(1, 1)).toBe(DURATION - END_MARGIN);
  });

  test('resumes when the duration is unknown', () => {
    savePosition(1, 1, 900, 0);
    expect(resumeAt(1, 1)).toBe(900);
  });
});

describe('savePosition', () => {
  beforeEach(() => {
    clearAllPositions();
  });

  test('rejects non-finite and negative times', () => {
    savePosition(2, 1, Number.NaN, DURATION);
    savePosition(2, 2, -5, DURATION);
    expect(getPosition(2, 1)).toBeNull();
    expect(getPosition(2, 2)).toBeNull();
  });

  test('keeps the earlier title and poster when metadata is omitted', () => {
    savePosition(3, 1, 100, DURATION, { title: 'One Piece', poster: 'op.jpg' });
    savePosition(3, 1, 120, DURATION);
    expect(getPosition(3, 1)).toMatchObject({ time: 120, title: 'One Piece', poster: 'op.jpg' });
  });

  test('flushes the debounced write on demand', () => {
    writes.length = 0;
    savePosition(4, 1, 500, DURATION, { title: 'Bleach' });
    flushPositions();
    const last = JSON.parse(writes[writes.length - 1] ?? '{}');
    expect(last['4:1']).toMatchObject({ time: 500, title: 'Bleach' });
  });
});

describe('clearPosition', () => {
  beforeEach(() => {
    clearAllPositions();
  });

  test('removes only the given episode', () => {
    savePosition(5, 1, 200, DURATION);
    savePosition(5, 2, 200, DURATION);
    clearPosition(5, 1);
    expect(getPosition(5, 1)).toBeNull();
    expect(getPosition(5, 2)).not.toBeNull();
  });

  test('is a no-op for an unknown episode', () => {
    expect(() => clearPosition(99, 99)).not.toThrow();
  });
});

describe('continueEpisode', () => {
  beforeEach(() => {
    clearAllPositions();
  });

  test('returns the most recently touched resumable episode', async () => {
    savePosition(6, 1, 100, DURATION);
    await settle();
    savePosition(6, 2, 400, DURATION);
    expect(continueEpisode(6)).toMatchObject({ episode: 2, time: 400 });
  });

  test('skips finished and barely-started episodes', () => {
    savePosition(6, 1, MIN_RESUME - 5, DURATION);
    savePosition(6, 2, DURATION - END_MARGIN + 5, DURATION);
    expect(continueEpisode(6)).toBeNull();
  });

  test('ignores positions belonging to another title', () => {
    savePosition(7, 1, 300, DURATION);
    expect(continueEpisode(8)).toBeNull();
  });
});

describe('continueWatching', () => {
  beforeEach(() => {
    clearAllPositions();
  });

  test('orders by recency and honours the limit', async () => {
    savePosition(10, 1, 100, DURATION);
    await settle();
    savePosition(11, 1, 100, DURATION);
    await settle();
    savePosition(12, 1, 100, DURATION);

    const items = continueWatching(2);
    expect(items.map((i) => i.malId)).toEqual([12, 11]);
  });

  test('drops entries that are finished or barely started', () => {
    savePosition(13, 1, 10, DURATION);
    savePosition(13, 2, DURATION - 5, DURATION);
    savePosition(13, 3, 600, DURATION);
    expect(continueWatching().map((i) => i.episode)).toEqual([3]);
  });

  test('carries the stored title and poster through', () => {
    savePosition(14, 1, 400, DURATION, { title: 'Naruto', poster: 'n.jpg' });
    expect(continueWatching(1)[0]).toMatchObject({ malId: 14, episode: 1, title: 'Naruto', poster: 'n.jpg' });
  });

  test('returns an empty list when nothing is resumable', () => {
    expect(continueWatching()).toEqual([]);
  });
});
