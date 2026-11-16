import { useMemo, useSyncExternalStore } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';

const STORAGE_KEY = 'tsuki:positions:v1';
/** Below this the viewer barely started; above it they finished. Neither is worth resuming. */
const MIN_RESUME = 20;
const END_MARGIN = 45;

export interface PositionEntry {
  time: number;
  duration: number;
  at: number;
  title?: string | null;
  poster?: string | null;
}

export interface PositionMeta {
  title?: string | null;
  poster?: string | null;
}

type PositionMap = Record<string, PositionEntry>;

let entries: PositionMap = {};
let ready = false;
let loading: Promise<void> | null = null;
let writeTimer: ReturnType<typeof setTimeout> | null = null;
const listeners = new Set<() => void>();

function emit() {
  for (const fn of listeners) fn();
}

function flush() {
  writeTimer = null;
  AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(entries)).catch(() => {});
}

export function loadPositions(): Promise<void> {
  if (ready) return Promise.resolve();
  if (!loading) {
    loading = AsyncStorage.getItem(STORAGE_KEY)
      .then((raw) => {
        if (raw) entries = JSON.parse(raw) as PositionMap;
      })
      .catch(() => {})
      .then(() => {
        ready = true;
        emit();
      });
  }
  return loading;
}

const keyOf = (malId: number, ep: number) => `${malId}:${ep}`;

export function getPosition(malId: number, ep: number): PositionEntry | null {
  return entries[keyOf(malId, ep)] ?? null;
}

export function resumeAt(malId: number, ep: number): number {
  const hit = getPosition(malId, ep);
  if (!hit) return 0;
  if (hit.time < MIN_RESUME) return 0;
  if (hit.duration > 0 && hit.time > hit.duration - END_MARGIN) return 0;
  return hit.time;
}

export function savePosition(malId: number, ep: number, time: number, duration: number, meta?: PositionMeta) {
  if (!Number.isFinite(time) || time < 0) return;
  const key = keyOf(malId, ep);
  const prev = entries[key];
  entries = {
    ...entries,
    [key]: {
      time,
      duration,
      at: Date.now(),
      title: meta?.title ?? prev?.title ?? null,
      poster: meta?.poster ?? prev?.poster ?? null,
    },
  };
  emit();
  if (writeTimer) clearTimeout(writeTimer);
  writeTimer = setTimeout(flush, 1200);
}

export function flushPositions() {
  if (writeTimer) {
    clearTimeout(writeTimer);
    flush();
  }
}

export function clearPosition(malId: number, ep: number) {
  const key = keyOf(malId, ep);
  if (!(key in entries)) return;
  const next = { ...entries };
  delete next[key];
  entries = next;
  emit();
  if (writeTimer) clearTimeout(writeTimer);
  writeTimer = setTimeout(flush, 400);
}

export function clearAllPositions() {
  entries = {};
  emit();
  if (writeTimer) clearTimeout(writeTimer);
  writeTimer = setTimeout(flush, 200);
}

/** Most recently touched episode that still has a resumable position. */
export function continueEpisode(malId: number): { episode: number; time: number; duration: number } | null {
  let best: { episode: number; time: number; duration: number; at: number } | null = null;
  for (const [key, value] of Object.entries(entries)) {
    const [id, ep] = key.split(':');
    if (Number(id) !== malId) continue;
    if (value.time < MIN_RESUME) continue;
    if (value.duration > 0 && value.time > value.duration - END_MARGIN) continue;
    if (!best || value.at > best.at) best = { episode: Number(ep), time: value.time, duration: value.duration, at: value.at };
  }
  return best ? { episode: best.episode, time: best.time, duration: best.duration } : null;
}

export interface ContinueItem {
  malId: number;
  episode: number;
  time: number;
  duration: number;
  at: number;
  title: string | null;
  poster: string | null;
}

export function continueWatching(limit = 12): ContinueItem[] {
  const out: ContinueItem[] = [];
  for (const [key, value] of Object.entries(entries)) {
    if (value.time < MIN_RESUME) continue;
    if (value.duration > 0 && value.time > value.duration - END_MARGIN) continue;
    const [id, ep] = key.split(':');
    out.push({
      malId: Number(id),
      episode: Number(ep),
      time: value.time,
      duration: value.duration,
      at: value.at,
      title: value.title ?? null,
      poster: value.poster ?? null,
    });
  }
  return out.sort((a, b) => b.at - a.at).slice(0, limit);
}

function subscribe(fn: () => void) {
  listeners.add(fn);
  void loadPositions();
  return () => listeners.delete(fn);
}

const snapshot = () => entries;

/** Coarse signature so a playing episode doesn't re-render the detail page every tick. */
function resumeSignature(malId: number): string {
  const hit = continueEpisode(malId);
  if (!hit) return '';
  const bucket = hit.duration > 0 ? Math.round((hit.time / hit.duration) * 20) : 0;
  return `${hit.episode}:${bucket}`;
}

export function useContinueEpisode(malId: number) {
  const sig = useSyncExternalStore(subscribe, () => resumeSignature(malId), () => '');
  return useMemo(() => (sig ? continueEpisode(malId) : null), [sig, malId]);
}

function continueSignature(limit: number): string {
  return continueWatching(limit)
    .map((c) => `${c.malId}:${c.episode}:${c.duration > 0 ? Math.round((c.time / c.duration) * 20) : 0}`)
    .join(',');
}

export function useContinueWatching(limit = 12): ContinueItem[] {
  const sig = useSyncExternalStore(subscribe, () => continueSignature(limit), () => '');
  return useMemo(() => (sig ? continueWatching(limit) : []), [sig, limit]);
}

/** Re-renders when playback positions change; the map reference is stable between writes. */
export function usePositions(): PositionMap {
  return useSyncExternalStore(subscribe, snapshot, snapshot);
}