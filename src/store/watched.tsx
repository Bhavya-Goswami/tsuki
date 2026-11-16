import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { haptic } from '../utils/haptics';

const STORAGE_KEY = 'tsuki:watched:v1';

type WatchedMap = Record<number, number[]>;

interface WatchedContextValue {
  loaded: boolean;
  /** Raw malId -> episode numbers map, for aggregation (statistics, exports). */
  map: WatchedMap;
  isWatched: (malId: number, ep: number) => boolean;
  countFor: (malId: number) => number;
  toggle: (malId: number, ep: number) => void;
  mark: (malId: number, ep: number) => void;
  markAll: (malId: number, eps: number[]) => void;
  clear: (malId: number) => void;
  clearAll: () => void;
}

const WatchedContext = createContext<WatchedContextValue>({
  loaded: false,
  map: {},
  isWatched: () => false,
  countFor: () => 0,
  toggle: () => {},
  mark: () => {},
  markAll: () => {},
  clear: () => {},
  clearAll: () => {},
});

export function WatchedProvider({ children }: { children: React.ReactNode }) {
  const [map, setMap] = useState<WatchedMap>({});
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    AsyncStorage.getItem(STORAGE_KEY)
      .then((raw) => {
        if (raw) setMap(JSON.parse(raw));
      })
      .catch(() => {})
      .finally(() => setLoaded(true));
  }, []);

  const persist = useCallback((next: WatchedMap) => {
    AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(next)).catch(() => {});
  }, []);

  // Array.includes per tile was O(watched) — 100 tiles × 1180 episodes on One Piece.
  const sets = useMemo(() => {
    const out = new Map<number, Set<number>>();
    for (const key of Object.keys(map)) out.set(Number(key), new Set(map[Number(key)]));
    return out;
  }, [map]);

  const isWatched = useCallback((malId: number, ep: number) => sets.get(malId)?.has(ep) ?? false, [sets]);
  const countFor = useCallback((malId: number) => sets.get(malId)?.size ?? 0, [sets]);

  const toggle = useCallback(
    (malId: number, ep: number) => {
      haptic('light');
      setMap((prev) => {
        const cur = prev[malId] ?? [];
        const next = cur.includes(ep) ? cur.filter((n) => n !== ep) : [...cur, ep].sort((a, b) => a - b);
        const out = { ...prev, [malId]: next };
        persist(out);
        return out;
      });
    },
    [persist]
  );

  const markAll = useCallback(
    (malId: number, eps: number[]) => {
      haptic('medium');
      setMap((prev) => {
        const out = { ...prev, [malId]: [...eps].sort((a, b) => a - b) };
        persist(out);
        return out;
      });
    },
    [persist]
  );

  const mark = useCallback(
    (malId: number, ep: number) => {
      setMap((prev) => {
        const cur = prev[malId] ?? [];
        if (cur.includes(ep)) return prev;
        const out = { ...prev, [malId]: [...cur, ep].sort((a, b) => a - b) };
        persist(out);
        return out;
      });
    },
    [persist]
  );

  const clear = useCallback(
    (malId: number) => {
      setMap((prev) => {
        const out = { ...prev };
        delete out[malId];
        persist(out);
        return out;
      });
    },
    [persist]
  );

  const clearAll = useCallback(() => {
    setMap({});
    persist({});
  }, [persist]);

  const value = useMemo(
    () => ({ loaded, map, isWatched, countFor, toggle, mark, markAll, clear, clearAll }),
    [loaded, map, isWatched, countFor, toggle, mark, markAll, clear, clearAll]
  );
  return <WatchedContext.Provider value={value}>{children}</WatchedContext.Provider>;
}

export function useWatched() {
  return useContext(WatchedContext);
}