import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { StyleSheet, type ImageStyle, type TextStyle, type ViewStyle } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { ACCENTS, buildPalette, isValidHex, type Palette, type ThemeId } from '../theme';
import { setHapticsEnabled } from '../utils/haptics';
import {
  DEFAULT_SUBTITLE_LOOK,
  type SubtitleBackground,
  type SubtitlePosition,
  type SubtitleSize,
} from '../player/subtitles';

const STORAGE_KEY = 'tsuki:prefs:v1';

export type CardSize = 'compact' | 'cozy' | 'large';

export const CARD_SCALE: Record<CardSize, number> = { compact: 0.86, cozy: 1, large: 1.16 };

export interface HomeSections {
  hero: boolean;
  stats: boolean;
  continue: boolean;
  top10: boolean;
  lineup: boolean;
  acclaimed: boolean;
  classics: boolean;
  mosaic: boolean;
  genreRows: boolean;
}

export interface Prefs {
  theme: ThemeId;
  monochrome: boolean;
  accent: string;
  customAccent: string;
  reduceMotion: boolean;
  haptics: boolean;
  tabLabels: boolean;
  cardSize: CardSize;
  showScores: boolean;
  heroAutoplay: boolean;
  home: HomeSections;
  defaultAudio: 'sub' | 'dub';
  defaultSpeed: number;
  seekSeconds: number;
  autoplayNext: boolean;
  autoSkipIntro: boolean;
  autoSkipOutro: boolean;
  qualityCap: 'auto' | '1080' | '720' | '480';
  downloadAudio: 'sub' | 'dub';
  spoilerThumbs: boolean;
  subSize: SubtitleSize;
  subBackground: SubtitleBackground;
  subPosition: SubtitlePosition;
  /** Seconds; positive shows captions later. */
  subDelay: number;
}

export const DEFAULT_PREFS: Prefs = {
  theme: 'midnight',
  monochrome: false,
  accent: 'sakura',
  customAccent: '#FF4D6D',
  reduceMotion: false,
  haptics: true,
  tabLabels: true,
  cardSize: 'cozy',
  showScores: false,
  heroAutoplay: true,
  home: {
    hero: true,
    stats: true,
    continue: true,
    top10: true,
    lineup: true,
    acclaimed: true,
    classics: true,
    mosaic: true,
    genreRows: true,
  },
  defaultAudio: 'sub',
  defaultSpeed: 1,
  seekSeconds: 10,
  autoplayNext: true,
  autoSkipIntro: false,
  autoSkipOutro: false,
  qualityCap: 'auto',
  downloadAudio: 'sub',
  spoilerThumbs: false,
  subSize: DEFAULT_SUBTITLE_LOOK.size,
  subBackground: DEFAULT_SUBTITLE_LOOK.background,
  subPosition: DEFAULT_SUBTITLE_LOOK.position,
  subDelay: DEFAULT_SUBTITLE_LOOK.delay,
};

interface PrefsContextValue {
  prefs: Prefs;
  colors: Palette;
  playerColors: Palette;
  loaded: boolean;
  set: <K extends keyof Prefs>(key: K, value: Prefs[K]) => void;
  setHome: (key: keyof HomeSections, value: boolean) => void;
  reset: () => void;
}

const DEFAULT_ACCENT = ACCENTS[0].hex;

export function accentHexOf(prefs: Prefs): string {
  if (prefs.accent === 'custom') {
    return isValidHex(prefs.customAccent) ? prefs.customAccent : DEFAULT_ACCENT;
  }
  return ACCENTS.find((a) => a.id === prefs.accent)?.hex ?? DEFAULT_ACCENT;
}

const PrefsContext = createContext<PrefsContextValue>({
  prefs: DEFAULT_PREFS,
  colors: buildPalette('midnight', DEFAULT_ACCENT, false),
  playerColors: buildPalette('midnight', DEFAULT_ACCENT, false),
  loaded: false,
  set: () => {},
  setHome: () => {},
  reset: () => {},
});

function mergePrefs(raw: string | null): Prefs {
  if (!raw) return DEFAULT_PREFS;
  try {
    const parsed = JSON.parse(raw) as Partial<Prefs>;
    return { ...DEFAULT_PREFS, ...parsed, home: { ...DEFAULT_PREFS.home, ...(parsed.home ?? {}) } };
  } catch {
    return DEFAULT_PREFS;
  }
}

export function PrefsProvider({ children }: { children: React.ReactNode }) {
  const [prefs, setPrefs] = useState<Prefs>(DEFAULT_PREFS);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    AsyncStorage.getItem(STORAGE_KEY)
      .then((raw) => setPrefs(mergePrefs(raw)))
      .catch(() => {})
      .finally(() => setLoaded(true));
  }, []);

  useEffect(() => {
    setHapticsEnabled(prefs.haptics);
  }, [prefs.haptics]);

  const persist = useCallback((next: Prefs) => {
    AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(next)).catch(() => {});
  }, []);

  const set = useCallback(
    <K extends keyof Prefs>(key: K, value: Prefs[K]) => {
      setPrefs((prev) => {
        const next = { ...prev, [key]: value };
        persist(next);
        return next;
      });
    },
    [persist]
  );

  const setHome = useCallback(
    (key: keyof HomeSections, value: boolean) => {
      setPrefs((prev) => {
        const next = { ...prev, home: { ...prev.home, [key]: value } };
        persist(next);
        return next;
      });
    },
    [persist]
  );

  const reset = useCallback(() => {
    setPrefs(DEFAULT_PREFS);
    persist(DEFAULT_PREFS);
  }, [persist]);

  const accentHex = accentHexOf(prefs);
  const colors = useMemo(() => buildPalette(prefs.theme, accentHex, prefs.monochrome), [prefs.theme, accentHex, prefs.monochrome]);
  // The player chrome sits over video and stays dark in every theme; only the accent follows.
  const playerColors = useMemo(() => buildPalette('midnight', accentHex, prefs.monochrome), [accentHex, prefs.monochrome]);

  const value = useMemo(
    () => ({ prefs, colors, playerColors, loaded, set, setHome, reset }),
    [prefs, colors, playerColors, loaded, set, setHome, reset]
  );

  return <PrefsContext.Provider value={value}>{children}</PrefsContext.Provider>;
}

export function usePrefs() {
  return useContext(PrefsContext);
}

export function useTheme() {
  return useContext(PrefsContext);
}

type NamedStyles<T> = { [K in keyof T]: ViewStyle | TextStyle | ImageStyle };
type StyleFactory<T extends NamedStyles<T>> = (colors: Palette) => T;

/** Themed stylesheet: rebuilt only when the palette changes, shared by every consumer. */
export function useThemedStyles<T extends NamedStyles<T>>(make: StyleFactory<T>): T {
  const { colors } = usePrefs();
  return useMemo(() => StyleSheet.create(make(colors)), [colors, make]);
}

export function usePlayerStyles<T extends NamedStyles<T>>(make: StyleFactory<T>): T {
  const { playerColors } = usePrefs();
  return useMemo(() => StyleSheet.create(make(playerColors)), [playerColors, make]);
}