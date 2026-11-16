import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import type { StreamType } from '../api/playback';
import { createNativeFs, availableDiskSpace } from '../downloads/nativeFs';
import { DownloadCancelled, runEpisodeDownload, type DownloadFs } from '../downloads/engine';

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
}

export type EnqueueResult = 'queued' | 'exists' | 'unsupported';

interface DownloadsContextValue {
  supported: boolean;
  loaded: boolean;
  items: DownloadItem[];
  maxHeight: number;
  usedBytes: number;
  freeBytes: number;
  setMaxHeight: (height: number) => void;
  enqueue: (meta: EnqueueMeta) => EnqueueResult;
  get: (malId: number, episode: number) => DownloadItem | null;
  pause: (id: string) => void;
  resume: (id: string) => void;
  retry: (id: string) => void;
  remove: (id: string) => void;
  pauseAll: () => void;
  resumeAll: () => void;
  clearFinished: () => void;
}

const idOf = (malId: number, episode: number) => `${malId}-${episode}`;

let nativeStore: DownloadFs | null = null;
function fs(): DownloadFs | null {
  if (!nativeStore && Platform.OS !== 'web') nativeStore = createNativeFs();
  return nativeStore;
}

const noop = () => {};
const DownloadsContext = createContext<DownloadsContextValue>({
  supported: false,
  loaded: false,
  items: [],
  maxHeight: 720,
  usedBytes: 0,
  freeBytes: 0,
  setMaxHeight: noop,
  enqueue: () => 'unsupported',
  get: () => null,
  pause: noop,
  resume: noop,
  retry: noop,
  remove: noop,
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
  const pumpRef = useRef<() => Promise<void>>(async () => {});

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

  useEffect(() => {
    Promise.all([AsyncStorage.getItem(STORAGE_KEY), AsyncStorage.getItem(PREFS_KEY)])
      .then(([raw, prefs]) => {
        if (raw) {
          const parsed = JSON.parse(raw) as DownloadItem[];
          const store = supported ? fs() : null;
          // A run cannot survive a process restart; land it in a resumable state.
          const restored = parsed
            .map((it) => (it.status === 'running' ? { ...it, status: 'paused' as const } : it))
            // Android backup restores this index but never the app-private media, so a
            // "done" entry can outlive its file. Drop those instead of offering a dead play button.
            .filter((it) => it.status !== 'done' || !store || (!!it.file && store.sizeOf(it.file) > 0));
          itemsRef.current = restored;
          setItems(restored);
        }
        if (prefs) {
          const parsed = JSON.parse(prefs) as { maxHeight?: number };
          if (parsed.maxHeight) setMaxHeightState(parsed.maxHeight);
        }
      })
      .catch(() => {})
      .finally(() => {
        setLoaded(true);
        if (supported) setFreeBytes(availableDiskSpace());
      });
  }, [supported]);

  const pump = useCallback(async () => {
    if (running.current || !supported) return;
    const next = itemsRef.current.find((it) => it.status === 'queued');
    const store = fs();
    if (!next || !store) return;
    // Fail the item visibly rather than dying mid-write on a full disk; patching
    // re-runs this effect, which advances to the next queued item.
    const free = availableDiskSpace();
    if (free > 0 && free < SPACE_FLOOR) {
      patch(next.id, { status: 'error', error: 'Not enough free space to keep downloading.' });
      return;
    }
    running.current = true;
    const controller = new AbortController();
    controllers.current.set(next.id, controller);
    patch(next.id, { status: 'running', error: null });
    lastPublish.current.set(next.id, 0);

    try {
      const result = await runEpisodeDownload({
        id: next.id,
        target: { malId: next.malId, episode: next.episode, type: next.type, maxHeight },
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
          patch(next.id, { done: p.done, total: p.total, bytes: p.bytes, height: p.height, variantUrl: p.variantUrl });
        },
      });
      // The index should never claim a file the filesystem does not have.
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
        at: Date.now(),
      });
    } catch (e) {
      const current = itemsRef.current.find((it) => it.id === next.id);
      if (!current) {
        // removed while running — nothing to update
      } else if (e instanceof DownloadCancelled || controller.signal.aborted) {
        if (current.status === 'running') patch(next.id, { status: 'paused' });
      } else {
        patch(next.id, { status: 'error', error: e instanceof Error ? e.message : 'Download failed.' });
      }
    } finally {
      controllers.current.delete(next.id);
      running.current = false;
      setFreeBytes(availableDiskSpace());
      // Self-reference through a ref: the next queued item must start even when
      // this run ended without a state change (e.g. it was removed mid-flight).
      setTimeout(() => void pumpRef.current(), 400);
    }
  }, [maxHeight, patch, supported]);

  useEffect(() => {
    pumpRef.current = pump;
    if (loaded) void pump();
  }, [loaded, items, pump]);

  const enqueue = useCallback(
    (meta: EnqueueMeta): EnqueueResult => {
      if (!supported) return 'unsupported';
      const id = idOf(meta.malId, meta.episode);
      if (itemsRef.current.some((it) => it.id === id && it.status !== 'error')) return 'exists';
      const item: DownloadItem = {
        id,
        malId: meta.malId,
        episode: meta.episode,
        animeTitle: meta.animeTitle,
        episodeTitle: meta.episodeTitle ?? null,
        poster: meta.poster ?? null,
        type: meta.type ?? 'sub',
        status: 'queued',
        done: 0,
        total: 0,
        bytes: 0,
        height: 0,
        variantUrl: null,
        file: null,
        subtitleFile: null,
        error: null,
        at: Date.now(),
      };
      commit((prev) => [item, ...prev.filter((it) => it.id !== id)]);
      return 'queued';
    },
    [commit, supported]
  );

  const deleteFiles = useCallback((item: DownloadItem) => {
    const store = fs();
    if (!store) return;
    void store.remove(store.partPath(item.id)).catch(() => {});
    if (item.file) void store.remove(item.file).catch(() => {});
    if (item.subtitleFile) void store.remove(item.subtitleFile).catch(() => {});
  }, []);

  const pause = useCallback(
    (id: string) => {
      patch(id, { status: 'paused' });
      controllers.current.get(id)?.abort();
    },
    [patch]
  );

  const resume = useCallback(
    (id: string) => {
      patch(id, { status: 'queued', error: null });
    },
    [patch]
  );

  const retry = useCallback(
    (id: string) => {
      const item = itemsRef.current.find((it) => it.id === id);
      if (!item) return;
      const store = fs();
      if (store) void store.remove(store.partPath(id)).catch(() => {});
      patch(id, { status: 'queued', error: null, done: 0, total: 0, bytes: 0, variantUrl: null });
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

  const pauseAll = useCallback(() => {
    for (const it of itemsRef.current) {
      if (it.status === 'running' || it.status === 'queued') {
        controllers.current.get(it.id)?.abort();
        patch(it.id, { status: 'paused' });
      }
    }
  }, [patch]);

  const resumeAll = useCallback(() => {
    commit((prev) => prev.map((it) => (it.status === 'paused' ? { ...it, status: 'queued' as const } : it)));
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
    (malId: number, episode: number) => items.find((it) => it.malId === malId && it.episode === episode) ?? null,
    [items]
  );

  const usedBytes = useMemo(() => items.reduce((sum, it) => sum + it.bytes, 0), [items]);

  const value = useMemo(
    () => ({
      supported,
      loaded,
      items,
      maxHeight,
      usedBytes,
      freeBytes,
      setMaxHeight,
      enqueue,
      get,
      pause,
      resume,
      retry,
      remove,
      pauseAll,
      resumeAll,
      clearFinished,
    }),
    [supported, loaded, items, maxHeight, usedBytes, freeBytes, setMaxHeight, enqueue, get, pause, resume, retry, remove, pauseAll, resumeAll, clearFinished]
  );

  return <DownloadsContext.Provider value={value}>{children}</DownloadsContext.Provider>;
}

export function useDownloads() {
  return useContext(DownloadsContext);
}