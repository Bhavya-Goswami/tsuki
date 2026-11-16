import type { Anime } from '../api/types';

const cache = new Map<number, Anime>();

export function rememberAnime(anime: Anime) {
  cache.set(anime.malId, anime);
}

export function getCachedAnime(malId: number): Anime | null {
  return cache.get(malId) ?? null;
}

export function clearDetailCache() {
  cache.clear();
}