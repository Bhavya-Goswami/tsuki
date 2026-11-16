import type { AnimeMeta } from '../store/animeMeta';

/** Used only when a title's real episode length has never been observed. */
const DEFAULT_EPISODE_MINUTES = 24;

export interface WatchStatsInput {
  /** malId -> watched episode numbers. */
  watched: Record<number, number[]>;
  /** "malId:ep" -> last known playhead. */
  positions: Record<string, { time: number; duration: number }>;
  /** malId -> cached metadata, for titles, posters, genres and totals. */
  meta: Record<number, AnimeMeta>;
}

export interface GenreSlice {
  genre: string;
  episodes: number;
  share: number;
}

export interface SeriesSlice {
  malId: number;
  title: string;
  poster: string | null;
  episodes: number;
}

export interface WatchStats {
  episodes: number;
  series: number;
  completedSeries: number;
  minutes: number;
  genres: GenreSlice[];
  topSeries: SeriesSlice[];
}

function median(values: number[]): number | null {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = sorted.length >> 1;
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

/** Per-title episode lengths, learned from whatever playback actually reported. */
function durationsByTitle(positions: WatchStatsInput['positions']): Map<number, number[]> {
  const out = new Map<number, number[]>();
  for (const [key, value] of Object.entries(positions)) {
    if (!value || !(value.duration > 0)) continue;
    const malId = Number(key.split(':')[0]);
    if (!Number.isFinite(malId)) continue;
    const list = out.get(malId);
    if (list) list.push(value.duration);
    else out.set(malId, [value.duration]);
  }
  return out;
}

export function computeWatchStats({ watched, positions, meta }: WatchStatsInput): WatchStats {
  const durations = durationsByTitle(positions);
  const genreCounts = new Map<string, number>();
  const series: SeriesSlice[] = [];
  let episodes = 0;
  let seconds = 0;

  for (const [rawId, numbers] of Object.entries(watched)) {
    const malId = Number(rawId);
    if (!Number.isFinite(malId)) continue;
    const list = Array.isArray(numbers) ? numbers : [];
    const unique = new Set(list.filter((n) => Number.isFinite(n)));
    if (!unique.size) continue;

    const info = meta[malId];
    episodes += unique.size;
    series.push({
      malId,
      title: info?.title ?? `Anime ${malId}`,
      poster: info?.poster ?? null,
      episodes: unique.size,
    });

    // Prefer the length the player actually reported for that episode, then the
    // title's median, then a sane default so the total is never wildly off.
    const fallback = median(durations.get(malId) ?? []) ?? DEFAULT_EPISODE_MINUTES * 60;
    for (const ep of unique) {
      const pos = positions[`${malId}:${ep}`];
      seconds += pos && pos.duration > 0 ? pos.duration : fallback;
    }

    for (const genre of new Set(info?.genres ?? [])) {
      if (!genre) continue;
      genreCounts.set(genre, (genreCounts.get(genre) ?? 0) + unique.size);
    }
  }

  const genres: GenreSlice[] = [...genreCounts.entries()]
    .map(([genre, count]) => ({ genre, episodes: count, share: episodes > 0 ? count / episodes : 0 }))
    .sort((a, b) => b.episodes - a.episodes || a.genre.localeCompare(b.genre));

  const completedSeries = series.filter((s) => {
    const total = meta[s.malId]?.episodes;
    return typeof total === 'number' && total > 0 && s.episodes >= total;
  }).length;

  return {
    episodes,
    series: series.length,
    completedSeries,
    // Rounded to whole minutes so the UI never shows 12h 59.7m.
    minutes: Math.round(seconds / 60),
    genres,
    topSeries: series.sort((a, b) => b.episodes - a.episodes || a.title.localeCompare(b.title)).slice(0, 5),
  };
}

/** "3h 12m" / "48m" / "0m" — compact enough for a stat tile. */
export function formatDuration(minutes: number): string {
  if (!Number.isFinite(minutes) || minutes <= 0) return '0m';
  const whole = Math.round(minutes);
  const hours = Math.floor(whole / 60);
  const rest = whole % 60;
  if (!hours) return `${rest}m`;
  return rest ? `${hours}h ${rest}m` : `${hours}h`;
}
