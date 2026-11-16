import AsyncStorage from '@react-native-async-storage/async-storage';
import type { Anime } from '../api/types';

/**
 * A small persisted slice of catalogue data. My List keeps full Anime objects
 * already, but titles you merely opened would otherwise be gone after a
 * restart — and statistics need their genres and episode totals offline.
 */
const STORAGE_KEY = 'tsuki:anime-meta:v1';
const LIMIT = 500;

export interface AnimeMeta {
  malId: number;
  title: string;
  poster: string | null;
  genres: string[];
  episodes: number | null;
}

let meta: Record<number, AnimeMeta> = {};
let ready = false;
let loading: Promise<void> | null = null;
let writeTimer: ReturnType<typeof setTimeout> | null = null;

function lean(anime: Anime): AnimeMeta {
  return {
    malId: anime.malId,
    title: anime.title ?? `Anime ${anime.malId}`,
    poster: anime.poster ?? null,
    genres: Array.isArray(anime.genres) ? anime.genres.filter(Boolean) : [],
    episodes: typeof anime.episodes === 'number' ? anime.episodes : null,
  };
}

function persist() {
  if (writeTimer) clearTimeout(writeTimer);
  writeTimer = setTimeout(() => {
    writeTimer = null;
    AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(meta)).catch(() => {});
  }, 600);
}

export function loadAnimeMeta(): Promise<void> {
  if (ready) return Promise.resolve();
  if (!loading) {
    loading = AsyncStorage.getItem(STORAGE_KEY)
      .then((raw) => {
        if (raw) meta = JSON.parse(raw) as Record<number, AnimeMeta>;
      })
      .catch(() => {})
      .then(() => {
        ready = true;
      });
  }
  return loading;
}

export function rememberAnimeMeta(anime: Anime) {
  if (!anime || !Number.isFinite(anime.malId)) return;
  const next = lean(anime);
  meta = { ...meta, [next.malId]: next };
  const keys = Object.keys(meta);
  if (keys.length > LIMIT) {
    // Oldest key order is insertion order, which is close enough to least recent.
    const trimmed = { ...meta };
    for (const key of keys.slice(0, keys.length - LIMIT)) delete trimmed[Number(key)];
    meta = trimmed;
  }
  persist();
}

export function peekAnimeMeta(malId: number): AnimeMeta | null {
  return meta[malId] ?? null;
}

export function allAnimeMeta(): Record<number, AnimeMeta> {
  return meta;
}

export function clearAnimeMeta() {
  meta = {};
  persist();
}
