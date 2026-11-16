import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { haptic } from '../utils/haptics';
import type { Anime } from '../api/types';

const STORAGE_KEY = 'tsuki:my-list:v1';

interface MyListContextValue {
  items: Anime[];
  loaded: boolean;
  has: (malId: number) => boolean;
  toggle: (anime: Anime) => void;
  clearAll: () => void;
}

const MyListContext = createContext<MyListContextValue>({
  items: [],
  loaded: false,
  has: () => false,
  toggle: () => {},
  clearAll: () => {},
});

export function MyListProvider({ children }: { children: React.ReactNode }) {
  const [items, setItems] = useState<Anime[]>([]);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    AsyncStorage.getItem(STORAGE_KEY)
      .then((raw) => {
        if (raw) setItems(JSON.parse(raw));
      })
      .catch(() => {})
      .finally(() => setLoaded(true));
  }, []);

  const persist = useCallback((next: Anime[]) => {
    AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(next)).catch(() => {});
  }, []);

  const has = useCallback((malId: number) => items.some((a) => a.malId === malId), [items]);

  const toggle = useCallback(
    (anime: Anime) => {
      haptic('light');
      setItems((prev) => {
        const next = prev.some((a) => a.malId === anime.malId)
          ? prev.filter((a) => a.malId !== anime.malId)
          : [anime, ...prev];
        persist(next);
        return next;
      });
    },
    [persist]
  );

  const clearAll = useCallback(() => {
    setItems([]);
    persist([]);
  }, [persist]);

  const value = useMemo(() => ({ items, loaded, has, toggle, clearAll }), [items, loaded, has, toggle, clearAll]);
  return <MyListContext.Provider value={value}>{children}</MyListContext.Provider>;
}

export function useMyList() {
  return useContext(MyListContext);
}