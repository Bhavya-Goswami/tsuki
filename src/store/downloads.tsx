import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { AppState, Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import type { StreamType } from '../api/playback';
import type { NativeDownloadState } from '../../modules/tsuki-downloads';
import { createNativeFs, availableDiskSpace } from '../downloads/nativeFs';
import { removeLocalPlaylist } from '../downloads/localHls';
import { DownloadCancelled, runEpisodeDownload, type DownloadFs } from '../downloads/engine';
import {
  backgroundDownloadsEnabled,
  ensureNotificationPermission,
  readNativeStates,
  removeNativeJob,
  syncNativeJobs,
} from '../downloads/background';

const STORAGE_KEY = 'tsuki:downloads:v1';
const PREFS_KEY = 'tsuki:download-prefs:v1';
/** Below this the queue refuses to start rather than burn bandwidth into a full disk. */
const SPACE_FLOOR = 500 * 1024 * 1024;

export type DownloadStatus = 'queued' | 'running' | 'paused' | 'done' | 'error';

export interface DownloadItem {
  id: string;
  malId: number;
  episode: number;
  animeTitle: string;
  episodeTitle: string | null;
  poster: string | null;
  type: StreamType;
  status: DownloadStatus;
  done: number;
  total: number;
  bytes: number;
  height: number;
  maxHeight: number;
  speed: number;
  etaSeconds: number;
  variantUrl: string | null;
  file: string | null;
  subtitleFile: string | null;
  error: string | null;
  at: number;
}

export interface EnqueueMeta {
  malId: number;
  episode: number;
  animeTitle: string;
  episodeTitle?: string | null;
  poster?: string | null;
  type?: StreamType;
  maxHeight?: number;
}

export type EnqueueResult = 'queued' | 'exists' | 'unsupported';

interface DownloadsContextValue {
  supported: boolean;
  backgroundDownloads: boolean;
  loaded: boolean;
  items: DownloadItem[];
  maxHeight: number;
  usedBytes: number;
  freeBytes: number;
  setMaxHeight: (height: number) => void;
  enqueue: (meta: EnqueueMeta) => EnqueueResult;
  enqueueMany: (metas: EnqueueMeta[]) => number;
  get: (malId: number, episode: number, type?: StreamType) => DownloadItem | null;
  pause: (id: string) => void;
  resume: (id: string) => void;
  retry: (id: string) => void;
  remove: (id: string) => void;
  moveUp: (id: string) => void;
  pauseAll: () => void;
  resumeAll: () => void;
  clearFinished: () => void;
}

const idOf = (malId: number, episode: number, type: StreamType) => `${malId}-${episode}-${type}`;

function newItem(meta: EnqueueMeta, id: string, type: StreamType, maxHeight: number): DownloadItem {
  return {
    id,
    malId: meta.malId,
    episode: meta.episode,
    animeTitle: meta.animeTitle,
    episodeTitle: meta.episodeTitle ?? null,
    poster: meta.poster ?? null,
    type,
    status: 'queued',
    done: 0,
    total: 0,
    bytes: 0,
    height: 0,
    maxHeight: meta.maxHeight ?? maxHeight,
    speed: 0,
    etaSeconds: 0,
    variantUrl: null,
    file: null,
    subtitleFile: null,
    error: null,
    at: Date.now(),
  };
}

function mergeNativeStates(items: DownloadItem[], states: NativeDownloadState[]): DownloadItem[] {
  const byId = new Map(states.map((state) => [state.id, state]));
  const seen = new Set<string>();
  const merged = items.flatMap((item) => {
    const state = byId.get(item.id);
    if (!state) return [item];
    seen.add(item.id);
    return [{
      ...item,
      malId: state.malId,
      episode: state.episode,
      animeTitle: state.animeTitle,
      episodeTitle: state.episodeTitle,
      poster: state.poster,
      type: state.type,
      maxHeight: state.maxHeight,
      status: state.status,
      done: state.done,
      total: state.total,
      bytes: state.bytes,
      height: state.height,
      speed: state.speed,
      etaSeconds: state.etaSeconds,
      variantUrl: state.variantUrl,
      file: state.file,
      subtitleFile: state.subtitleFile,
      error: state.error,
      at: state.at,
    }];
  });
  for (const state of states) {
    if (seen.has(state.id)) continue;
    merged.push({
      id: state.id,
      malId: state.malId,
      episode: state.episode,
      animeTitle: state.animeTitle,
      episodeTitle: state.episodeTitle,
      poster: state.poster,
      type: state.type,
      maxHeight: state.maxHeight,
      status: state.status,
      done: state.done,
      total: state.total,
      bytes: state.bytes,
      height: state.height,
      speed: state.speed,
      etaSeconds: state.etaSeconds,
      variantUrl: state.variantUrl,
      file: state.file,
      subtitleFile: state.subtitleFile,
      error: state.error,
      at: state.at,
    });
  }
  return merged;
}

let nativeStore: DownloadFs | null = null;
function fs(): DownloadFs | null {
  if (!nativeStore && Platform.OS !== 'web') nativeStore = createNativeFs();
  return nativeStore;
}

const noop = () => {};
const DownloadsContext = createContext<DownloadsContextValue>({
  supported: false,
  backgroundDownloads: false,
  loaded: false,
  items: [],
  maxHeight: 720,
  usedBytes: 0,
  freeBytes: 0,
  setMaxHeight: noop,
  enqueue: () => 'unsupported',
  enqueueMany: () => 0,
  get: () => null,
  pause: noop,
  resume: noop,
  retry: noop,
  remove: noop,
  moveUp: noop,
  pauseAll: noop,
  resumeAll: noop,
  clearFinished: noop,
});

export function DownloadsProvider({ children }: { children: React.ReactNode }) {
  const supported = Platform.OS !== 'web';
  const [items, setItems] = useState<DownloadItem[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [maxHeight, setMaxHeightState] = useState(720);
  const [freeBytes, setFreeBytes] = useState(0);

  const itemsRef = useRef<DownloadItem[]>([]);
  const controllers = useRef(new Map<string, AbortController>());
  const running = useRef(false);
  const writeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastPublish = useRef(new Map<string, number>());
  const speedSamples = useRef(new Map<string, { at: number; bytes: number; speed: number }>());
  const pumpRef = useRef<() => Promise<void>>(async () => {});
  const nativeQueue = useRef<Promise<void>>(Promise.resolve());

  const persist = useCallback((next: DownloadItem[]) => {
    if (writeTimer.current) clearTimeout(writeTimer.current);
    writeTimer.current = setTimeout(() => {
      writeTimer.current = null;
      AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(next)).catch(() => {});
    }, 900);
  }, []);

  const commit = useCallback(
    (updater: (prev: DownloadItem[]) => DownloadItem[]) => {
      setItems((prev) => {
        const next = updater(prev);
        if (JSON.stringify(next) === JSON.stringify(prev)) return prev;
        itemsRef.current = next;
        persist(next);
        return next;
      });
    },
    [persist]
  );

  const patch = useCallback(
    (id: string, changes: Partial<DownloadItem>) => {
      commit((prev) => prev.map((it) => (it.id === id ? { ...it, ...changes } : it)));
    },
    [commit]
  );

  const applyNativeStates = useCallback(
    (states: NativeDownloadState[]) => {
      const store = fs();
      const missing = new Set(states
        .filter((state) => state.status === 'done' && (!store || !state.file || store.sizeOf(state.file) <= 0))
        .map((state) => state.id));
      const verified = store
        ? states.filter((state) => state.status !== 'done' || (!!state.file && store.sizeOf(state.file) > 0))
        : states;
      commit((prev) => mergeNativeStates(prev, verified).map((item) => (
        missing.has(item.id) && item.status === 'done'
          ? { ...item, status: 'error' as const, file: null, subtitleFile: null, error: 'The saved file is missing. Retry to download it again.', speed: 0, etaSeconds: 0 }
          : item
      )));
      if (supported) setFreeBytes(availableDiskSpace());
    },
    [commit, supported]
  );

  const requestNativeSync = useCallback(() => {
    if (!backgroundDownloadsEnabled) return;
    nativeQueue.current = nativeQueue.current
      .catch(() => {})
      .then(async () => {
        const states = await syncNativeJobs(itemsRef.current);
        if (states) applyNativeStates(states);
      })
      .catch(() => {});
  }, [applyNativeStates]);

  useEffect(() => {
    Promise.all([AsyncStorage.getItem(STORAGE_KEY), AsyncStorage.getItem(PREFS_KEY)])
      .then(([raw, prefs]) => {
        let preferredHeight = 720;
        if (prefs) {
          const parsed = JSON.parse(prefs) as { maxHeight?: number };
          preferredHeight = parsed.maxHeight ?? 720;
          setMaxHeightState(preferredHeight);
        }
        let restored: DownloadItem[] = [];
        if (raw) {
          const parsed = JSON.parse(raw) as DownloadItem[];
          const store = supported ? fs() : null;
          restored = parsed
            .map((item) => {
              const legacy = !/-(sub|dub)$/.test(item.id);
              let next: DownloadItem = {
                ...item,
                maxHeight: item.maxHeight ?? preferredHeight,
                speed: item.speed ?? 0,
                etaSeconds: item.etaSeconds ?? 0,
              };
              if (legacy) {
                next = { ...next, id: `${next.id}-${next.type}` };
                if (next.status !== 'done') {
                  next = { ...next, done: 0, total: 0, bytes: 0, variantUrl: null, speed: 0, etaSeconds: 0 };
                }
              }
              if (!backgroundDownloadsEnabled && next.status === 'running') {
                next = { ...next, status: 'paused', speed: 0, etaSeconds: 0 };
              }
              return next;
            })
            .filter((item) => item.status !== 'done' || !store || (!!item.file && store.sizeOf(item.file) > 0));
        }
        const states = backgroundDownloadsEnabled ? readNativeStates() : null;
        const merged = states ? mergeNativeStates(restored, states) : restored;
        itemsRef.current = merged;
        setItems(merged);
        persist(merged);
      })
      .catch(() => {})
      .finally(() => {
        setLoaded(true);
        if (supported) setFreeBytes(availableDiskSpace());
      });
  }, [persist, supported]);

  const nativeSignature = useMemo(
    () => JSON.stringify(items.map((item, index) => [index, item.id, item.status, item.maxHeight, item.error])),
    [items]
  );

  useEffect(() => {
    if (loaded && backgroundDownloadsEnabled) requestNativeSync();
  }, [loaded, nativeSignature, requestNativeSync]);

  useEffect(() => {
    if (!loaded || !backgroundDownloadsEnabled) return;
    const refresh = () => {
      if (AppState.currentState === 'active') {
        const states = readNativeStates();
        if (states) applyNativeStates(states);
      }
    };
    const timer = setInterval(refresh, 1200);
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') refresh();
    });
    return () => {
      clearInterval(timer);
      subscription.remove();
    };
  }, [applyNativeStates, loaded]);

  const pump = useCallback(async () => {
    if (!supported) return;
    const next = itemsRef.current.find((it) => it.status === 'queued');
    if (!next) return;
    if (backgroundDownloadsEnabled) {
      requestNativeSync();
      return;
    }
    if (running.current) return;
    const store = fs();
    if (!store) return;
    const free = availableDiskSpace();
    if (free > 0 && free < SPACE_FLOOR) {
      patch(next.id, { status: 'error', error: 'Not enough free space to keep downloading.', speed: 0, etaSeconds: 0 });
      return;
    }
    running.current = true;
    const controller = new AbortController();
    controllers.current.set(next.id, controller);
    patch(next.id, { status: 'running', error: null, speed: 0, etaSeconds: 0 });
    lastPublish.current.set(next.id, 0);
    speedSamples.current.set(next.id, { at: Date.now(), bytes: next.bytes, speed: 0 });

    try {
      const result = await runEpisodeDownload({
        id: next.id,
        target: { malId: next.malId, episode: next.episode, type: next.type, maxHeight: next.maxHeight },
        fs: store,
        signal: controller.signal,
        resumeFrom: next.done,
        resumeSegments: next.total,
        resumeVariant: next.variantUrl,
        onProgress: (p) => {
          const now = Date.now();
          const last = lastPublish.current.get(next.id) ?? 0;
          if (p.done < p.total && now - last < 500) return;
          lastPublish.current.set(next.id, now);
          const previous = speedSamples.current.get(next.id);
          const elapsed = previous ? Math.max(1, now - previous.at) : 1000;
          const instant = previous ? Math.max(0, ((p.bytes - previous.bytes) * 1000) / elapsed) : 0;
          const speed = previous?.speed ? (previous.speed * 2 + instant) / 3 : instant;
          const average = p.done > 0 ? p.bytes / p.done : 0;
          const etaSeconds = speed > 0 ? Math.max(0, ((p.total - p.done) * average) / speed) : 0;
          speedSamples.current.set(next.id, { at: now, bytes: p.bytes, speed });
          patch(next.id, {
            done: p.done,
            total: p.total,
            bytes: p.bytes,
            height: p.height,
            variantUrl: p.variantUrl,
            speed,
            etaSeconds,
          });
        },
      });
      if (store.sizeOf(result.file) <= 0) throw new Error('The saved file could not be verified on disk.');
      patch(next.id, {
        status: 'done',
        done: result.segments,
        total: result.segments,
        bytes: result.bytes,
        height: result.height,
        file: result.file,
        subtitleFile: result.subtitleFile,
        error: null,
        speed: 0,
        etaSeconds: 0,
        at: Date.now(),
      });
    } catch (e) {
      const current = itemsRef.current.find((it) => it.id === next.id);
      if (!current) {
        // Removed while running.
      } else if (e instanceof DownloadCancelled || controller.signal.aborted) {
        if (current.status === 'running') patch(next.id, { status: 'paused', speed: 0, etaSeconds: 0 });
      } else {
        patch(next.id, { status: 'error', error: e instanceof Error ? e.message : 'Download failed.', speed: 0, etaSeconds: 0 });
      }
    } finally {
      controllers.current.delete(next.id);
      speedSamples.current.delete(next.id);
      running.current = false;
      setFreeBytes(availableDiskSpace());
      setTimeout(() => void pumpRef.current(), 400);
    }
  }, [patch, requestNativeSync, supported]);

  useEffect(() => {
    pumpRef.current = pump;
    if (loaded) void pump();
  }, [loaded, items, pump]);

  const enqueue = useCallback(
    (meta: EnqueueMeta): EnqueueResult => {
      if (!supported) return 'unsupported';
      const type = meta.type ?? 'sub';
      const id = idOf(meta.malId, meta.episode, type);
      if (itemsRef.current.some((it) => it.id === id && it.status !== 'error')) return 'exists';
      void ensureNotificationPermission();
      commit((prev) => [newItem(meta, id, type, maxHeight), ...prev.filter((it) => it.id !== id)]);
      return 'queued';
    },
    [commit, maxHeight, supported]
  );

  /** Bulk queue in one commit. Episodes run in ascending order, ahead of older queued items. */
  const enqueueMany = useCallback(
    (metas: EnqueueMeta[]): number => {
      if (!supported) return 0;
      const fresh: DownloadItem[] = [];
      for (const meta of metas) {
        const type = meta.type ?? 'sub';
        const id = idOf(meta.malId, meta.episode, type);
        if (fresh.some((it) => it.id === id)) continue;
        if (itemsRef.current.some((it) => it.id === id && it.status !== 'error')) continue;
        fresh.push(newItem(meta, id, type, maxHeight));
      }
      if (!fresh.length) return 0;
      void ensureNotificationPermission();
      const ids = new Set(fresh.map((it) => it.id));
      commit((prev) => [...fresh, ...prev.filter((it) => !ids.has(it.id))]);
      return fresh.length;
    },
    [commit, maxHeight, supported]
  );

  const deleteFiles = useCallback((item: DownloadItem) => {
    removeNativeJob(item.id);
    const store = fs();
    if (!store) return;
    void store.remove(store.partPath(item.id)).catch(() => {});
    if (item.file) {
      void store.remove(item.file).catch(() => {});
      removeLocalPlaylist(item.file);
    }
    if (item.subtitleFile) void store.remove(item.subtitleFile).catch(() => {});
  }, []);

  const pause = useCallback(
    (id: string) => {
      patch(id, { status: 'paused', speed: 0, etaSeconds: 0 });
      controllers.current.get(id)?.abort();
    },
    [patch]
  );

  const resume = useCallback(
    (id: string) => {
      patch(id, { status: 'queued', error: null, speed: 0, etaSeconds: 0 });
    },
    [patch]
  );

  const retry = useCallback(
    (id: string) => {
      const item = itemsRef.current.find((it) => it.id === id);
      if (!item) return;
      const store = fs();
      if (store) void store.remove(store.partPath(id)).catch(() => {});
      patch(id, { status: 'queued', error: null, done: 0, total: 0, bytes: 0, height: 0, variantUrl: null, speed: 0, etaSeconds: 0 });
    },
    [patch]
  );

  const remove = useCallback(
    (id: string) => {
      const item = itemsRef.current.find((it) => it.id === id);
      controllers.current.get(id)?.abort();
      controllers.current.delete(id);
      if (item) deleteFiles(item);
      commit((prev) => prev.filter((it) => it.id !== id));
      if (supported) setFreeBytes(availableDiskSpace());
    },
    [commit, deleteFiles, supported]
  );

  const moveUp = useCallback(
    (id: string) => {
      commit((prev) => {
        const index = prev.findIndex((item) => item.id === id);
        if (index <= 0) return prev;
        const next = [...prev];
        [next[index - 1], next[index]] = [next[index], next[index - 1]];
        return next;
      });
    },
    [commit]
  );

  const pauseAll = useCallback(() => {
    for (const item of itemsRef.current) {
      if (item.status === 'running' || item.status === 'queued') controllers.current.get(item.id)?.abort();
    }
    commit((prev) => prev.map((item) => (
      item.status === 'running' || item.status === 'queued'
        ? { ...item, status: 'paused' as const, speed: 0, etaSeconds: 0 }
        : item
    )));
  }, [commit]);

  const resumeAll = useCallback(() => {
    commit((prev) => prev.map((item) => (
      item.status === 'paused' ? { ...item, status: 'queued' as const, error: null, speed: 0, etaSeconds: 0 } : item
    )));
  }, [commit]);

  const clearFinished = useCallback(() => {
    for (const it of itemsRef.current) if (it.status === 'done') deleteFiles(it);
    commit((prev) => prev.filter((it) => it.status !== 'done'));
    if (supported) setFreeBytes(availableDiskSpace());
  }, [commit, deleteFiles, supported]);

  const setMaxHeight = useCallback((height: number) => {
    setMaxHeightState(height);
    AsyncStorage.setItem(PREFS_KEY, JSON.stringify({ maxHeight: height })).catch(() => {});
  }, []);

  const get = useCallback(
    (malId: number, episode: number, type?: StreamType) => {
      const matches = items.filter(
        (it) => it.malId === malId && it.episode === episode && (!type || it.type === type)
      );
      return matches.find((it) => it.status === 'done') ?? matches[0] ?? null;
    },
    [items]
  );

  const usedBytes = useMemo(() => items.reduce((sum, it) => sum + it.bytes, 0), [items]);

  const value = useMemo(
    () => ({
      supported,
      backgroundDownloads: backgroundDownloadsEnabled,
      loaded,
      items,
      maxHeight,
      usedBytes,
      freeBytes,
      setMaxHeight,
      enqueue,
      enqueueMany,
      get,
      pause,
      resume,
      retry,
      remove,
      moveUp,
      pauseAll,
      resumeAll,
      clearFinished,
    }),
    [supported, loaded, items, maxHeight, usedBytes, freeBytes, setMaxHeight, enqueue, enqueueMany, get, pause, resume, retry, remove, moveUp, pauseAll, resumeAll, clearFinished]
  );

  return <DownloadsContext.Provider value={value}>{children}</DownloadsContext.Provider>;
}

export function useDownloads() {
  return useContext(DownloadsContext);
}