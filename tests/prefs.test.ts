import { describe, expect, mock, test } from 'bun:test';

// prefs.tsx only touches StyleSheet at runtime; the rest of its react-native
// imports are types. Stub the module so Bun never parses React Native's Flow
// sources, and stub the two side-effectful modules it pulls in.
mock.module('react-native', () => ({
  StyleSheet: { create: (styles: unknown) => styles, hairlineWidth: 1 },
  Platform: { OS: 'android', select: (options: Record<string, unknown>) => options.android ?? options.default },
}));

mock.module('expo-haptics', () => ({
  selectionAsync: async () => {},
  impactAsync: async () => {},
  ImpactFeedbackStyle: { Light: 'light', Medium: 'medium', Heavy: 'heavy' },
}));

mock.module('@react-native-async-storage/async-storage', () => ({
  default: {
    getItem: async () => null,
    setItem: async () => {},
    removeItem: async () => {},
  },
}));

const { accentHexOf, DEFAULT_PREFS, CARD_SCALE } = await import('../src/store/prefs');
const { ACCENTS } = await import('../src/theme');

const withPrefs = (patch: Partial<typeof DEFAULT_PREFS>) => ({ ...DEFAULT_PREFS, ...patch });

describe('accentHexOf', () => {
  test('resolves a known accent id to its hex', () => {
    const sakura = ACCENTS.find((a) => a.id === 'sakura');
    expect(accentHexOf(withPrefs({ accent: 'sakura' }))).toBe(sakura?.hex);
  });

  test('returns the custom hex when one is set', () => {
    expect(accentHexOf(withPrefs({ accent: 'custom', customAccent: '#00FF00' }))).toBe('#00FF00');
  });

  test('falls back to the default accent for a malformed custom hex', () => {
    const fallback = ACCENTS[0].hex;
    expect(accentHexOf(withPrefs({ accent: 'custom', customAccent: 'not-a-colour' }))).toBe(fallback);
    expect(accentHexOf(withPrefs({ accent: 'custom', customAccent: '#FFF' }))).toBe(fallback);
  });

  test('falls back for an accent id that no longer exists', () => {
    // Guards against a removed theme id leaving the UI with an undefined colour.
    expect(accentHexOf(withPrefs({ accent: 'retired-theme' as never }))).toBe(ACCENTS[0].hex);
  });

  test('always returns a usable hex regardless of stored prefs', () => {
    for (const accent of [...ACCENTS.map((a) => a.id), 'custom', 'garbage']) {
      expect(accentHexOf(withPrefs({ accent }))).toMatch(/^#[0-9A-Fa-f]{6}$/);
    }
  });
});

describe('DEFAULT_PREFS', () => {
  test('ships sub audio with the quality cap disabled', () => {
    expect(DEFAULT_PREFS.defaultAudio).toBe('sub');
    expect(DEFAULT_PREFS.qualityCap).toBe('auto');
    expect(DEFAULT_PREFS.defaultSpeed).toBe(1);
  });

  test('keeps autoplay on but manual intro skipping', () => {
    // Auto-skipping intros by default would surprise a first-time viewer.
    expect(DEFAULT_PREFS.autoplayNext).toBe(true);
    expect(DEFAULT_PREFS.autoSkipIntro).toBe(false);
    expect(DEFAULT_PREFS.autoSkipOutro).toBe(false);
  });

  test('enables every home section so a fresh install is not empty', () => {
    expect(Object.values(DEFAULT_PREFS.home).every(Boolean)).toBe(true);
  });

  test('references a card size that exists in the scale table', () => {
    expect(CARD_SCALE[DEFAULT_PREFS.cardSize]).toBe(1);
  });
});
