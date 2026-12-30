import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import Animated, { FadeIn, FadeInUp, FadeOut } from 'react-native-reanimated';
import { BlurView } from 'expo-blur';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import type { Anime } from '../api/types';
import type { StreamType } from '../api/playback';
import { useDownloads } from '../store/downloads';
import { usePrefs, useThemedStyles } from '../store/prefs';
import { useWatched } from '../store/watched';
import { font, type Palette } from '../theme';
import { haptic } from '../utils/haptics';
import { LangToggle } from './LangToggle';
import { Toggle } from './Toggle';

const QUALITIES = [480, 720, 1080];

interface Props {
  anime: Anime;
  total: number | null;
  initial: { from: number; to: number };
  onClose: () => void;
  notify: (msg: string) => void;
}

const clamp = (n: number, lo: number, hi: number) => Math.min(Math.max(n, lo), hi);

export function BulkDownloadSheet({ anime, total, initial, onClose, notify }: Props) {
  const { colors, prefs, set } = usePrefs();
  const styles = useThemedStyles(makeStyles);
  const { supported, backgroundDownloads, maxHeight, setMaxHeight, enqueueMany, get } = useDownloads();
  const { isWatched } = useWatched();

  const [fromStr, setFromStr] = useState(String(initial.from));
  const [toStr, setToStr] = useState(String(initial.to));
  const [skipWatched, setSkipWatched] = useState(false);

  const lang: StreamType = prefs.downloadAudio;
  const cap = total ?? Math.max(initial.to, 99999);
  const from = clamp(Number.parseInt(fromStr, 10) || 1, 1, cap);
  const to = clamp(Number.parseInt(toStr, 10) || from, from, cap);

  const episodes = Array.from({ length: to - from + 1 }, (_, i) => from + i);
  const candidates = skipWatched ? episodes.filter((ep) => !isWatched(anime.malId, ep)) : episodes;
  const isNew = (ep: number) => {
    const item = get(anime.malId, ep, lang);
    return !item || item.status === 'error';
  };
  const fresh = candidates.filter(isNew);
  const existing = candidates.length - fresh.length;

  const queue = () => {
    haptic('light');
    if (!supported) {
      notify('Downloads work in the Android app');
      onClose();
      return;
    }
    const count = enqueueMany(
      fresh.map((episode) => ({
        malId: anime.malId,
        episode,
        animeTitle: anime.title,
        poster: anime.poster,
        type: lang,
      }))
    );
    notify(
      count > 0
        ? `Queued ${count} episode${count === 1 ? '' : 's'} · ${lang.toUpperCase()}${backgroundDownloads ? ' · background' : ''}`
        : 'Everything in this range is already queued'
    );
    onClose();
  };

  const rangeActive = (f: number, t: number) => from === f && to === t;

  return (
    <Animated.View
      entering={prefs.reduceMotion ? undefined : FadeIn.duration(200)}
      exiting={prefs.reduceMotion ? undefined : FadeOut.duration(180)}
      style={styles.overlay}
    >
      <Pressable accessibilityRole="button" accessibilityLabel="Close bulk download" style={StyleSheet.absoluteFill} onPress={onClose}>
        <BlurView intensity={40} tint={colors.blurTint} style={StyleSheet.absoluteFill} />
        <View style={[StyleSheet.absoluteFill, styles.scrim]} />
      </Pressable>
      <View style={styles.center} pointerEvents="box-none">
        <Animated.View
          entering={prefs.reduceMotion ? undefined : FadeInUp.duration(340).springify().damping(20)}
          style={styles.card}
        >
          <ScrollView showsVerticalScrollIndicator={false} bounces={false}>
            <View style={styles.body}>
              <View style={styles.head}>
                <View style={styles.headIcon}>
                  <Ionicons name="download" size={16} color={colors.accentHi} />
                </View>
                <View style={styles.headText}>
                  <Text style={styles.title}>Bulk download</Text>
                  <Text style={styles.subtitle} numberOfLines={1}>{anime.title}</Text>
                </View>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Close"
                  hitSlop={6}
                  style={({ pressed }) => [styles.closeBtn, pressed && { opacity: 0.6 }]}
                  onPress={onClose}
                >
                  <Ionicons name="close" size={15} color={colors.textDim} />
                </Pressable>
              </View>

              <View style={styles.optionRow}>
                <Text style={styles.optionLabel}>Audio</Text>
                <LangToggle value={lang} onChange={(v) => set('downloadAudio', v)} />
              </View>

              <View style={styles.optionRow}>
                <Text style={styles.optionLabel}>Quality</Text>
                <View style={styles.chipRow}>
                  {QUALITIES.map((q) => (
                    <Pressable
                      key={q}
                      accessibilityRole="button"
                      accessibilityLabel={`Save at ${q}p`}
                      accessibilityState={{ selected: maxHeight === q }}
                      onPress={() => {
                        haptic('light');
                        setMaxHeight(q);
                      }}
                      style={({ pressed }) => [styles.chip, maxHeight === q && styles.chipOn, pressed && { opacity: 0.75 }]}
                    >
                      <Text style={[styles.chipText, maxHeight === q && styles.chipTextOn]}>{q}p</Text>
                    </Pressable>
                  ))}
                </View>
              </View>

              <View style={styles.rangeBlock}>
                <View style={styles.optionRow}>
                  <Text style={styles.optionLabel}>Episodes</Text>
                  <View style={styles.chipRow}>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={`Use current range ${initial.from} to ${initial.to}`}
                      onPress={() => {
                        setFromStr(String(initial.from));
                        setToStr(String(initial.to));
                      }}
                      style={({ pressed }) => [
                        styles.chip,
                        rangeActive(initial.from, initial.to) && styles.chipOn,
                        pressed && { opacity: 0.75 },
                      ]}
                    >
                      <Text style={[styles.chipText, rangeActive(initial.from, initial.to) && styles.chipTextOn]}>
                        EP {initial.from}–{initial.to}
                      </Text>
                    </Pressable>
                    {!!total && (
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={`Use all ${total} episodes`}
                        onPress={() => {
                          setFromStr('1');
                          setToStr(String(total));
                        }}
                        style={({ pressed }) => [styles.chip, rangeActive(1, total) && styles.chipOn, pressed && { opacity: 0.75 }]}
                      >
                        <Text style={[styles.chipText, rangeActive(1, total) && styles.chipTextOn]}>All {total}</Text>
                      </Pressable>
                    )}
                  </View>
                </View>
                <View style={styles.rangeRow}>
                  <TextInput
                    accessibilityLabel="First episode to download"
                    style={styles.rangeInput}
                    value={fromStr}
                    onChangeText={setFromStr}
                    keyboardType="number-pad"
                    maxLength={5}
                    selectTextOnFocus
                    placeholder="From"
                    placeholderTextColor={colors.textFaint}
                  />
                  <Text style={styles.rangeDash}>–</Text>
                  <TextInput
                    accessibilityLabel="Last episode to download"
                    style={styles.rangeInput}
                    value={toStr}
                    onChangeText={setToStr}
                    keyboardType="number-pad"
                    maxLength={5}
                    selectTextOnFocus
                    placeholder="To"
                    placeholderTextColor={colors.textFaint}
                  />
                </View>
              </View>

              <View style={styles.optionRow}>
                <View style={styles.skipText}>
                  <Text style={styles.optionLabel}>Skip watched</Text>
                  <Text style={styles.optionSub}>Leave out episodes you already finished</Text>
                </View>
                <Toggle label="Skip watched episodes" value={skipWatched} onChange={setSkipWatched} />
              </View>

              <View style={styles.summary}>
                <Ionicons
                  name={fresh.length ? 'cloud-download-outline' : 'checkmark-circle'}
                  size={15}
                  color={fresh.length ? colors.violet : colors.success}
                />
                <View style={styles.summaryText}>
                  <Text style={styles.summaryMain}>
                    {fresh.length
                      ? `${fresh.length} episode${fresh.length === 1 ? '' : 's'} · ${lang.toUpperCase()} · ${maxHeight}p`
                      : 'Nothing new to queue in this range'}
                  </Text>
                  {existing > 0 && (
                    <Text style={styles.summarySub}>{existing} already in downloads — skipped</Text>
                  )}
                </View>
              </View>

              <Pressable
                accessibilityRole="button"
                accessibilityLabel={fresh.length ? `Queue ${fresh.length} episodes` : 'Nothing to queue'}
                disabled={!fresh.length}
                style={({ pressed }) => [styles.cta, !fresh.length && styles.ctaOff, pressed && { transform: [{ scale: 0.985 }] }]}
                onPress={queue}
              >
                {!!fresh.length && (
                  <LinearGradient
                    colors={[colors.accentHi, colors.accent]}
                    start={{ x: 0, y: 0 }}
                    end={{ x: 1, y: 1 }}
                    style={StyleSheet.absoluteFill}
                    pointerEvents="none"
                  />
                )}
                <Ionicons name="arrow-down-circle" size={17} color={fresh.length ? colors.onAccent : colors.textFaint} />
                <Text style={[styles.ctaText, !fresh.length && styles.ctaTextOff]}>
                  {fresh.length ? `Queue ${fresh.length} episode${fresh.length === 1 ? '' : 's'}` : 'Nothing to queue'}
                </Text>
              </Pressable>

              {!supported ? (
                <Text style={styles.webNote}>Saving episodes runs in the Tsuki Android app.</Text>
              ) : backgroundDownloads ? (
                <Text style={styles.webNote}>The queue keeps downloading when you leave Tsuki.</Text>
              ) : null}
            </View>
          </ScrollView>
        </Animated.View>
      </View>
    </Animated.View>
  );
}

const makeStyles = (colors: Palette) => ({
  overlay: {
    ...StyleSheet.absoluteFill,
    zIndex: 60,
  },
  scrim: {
    backgroundColor: 'rgba(4,4,9,0.55)',
  },
  center: {
    ...StyleSheet.absoluteFill,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    padding: 22,
  },
  card: {
    width: '100%',
    maxWidth: 420,
    maxHeight: '100%',
    backgroundColor: colors.surface,
    borderRadius: 24,
    borderWidth: 1,
    borderColor: colors.hairlineHi,
    boxShadow: `0px 24px 60px ${colors.shadow}`,
  },
  body: {
    padding: 18,
    gap: 15,
  },
  head: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 11,
  },
  headIcon: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    backgroundColor: colors.accentSoft,
    borderWidth: 1,
    borderColor: colors.accentBorder,
  },
  headText: {
    flex: 1,
    minWidth: 0,
    gap: 1,
  },
  title: {
    fontFamily: font.displayBold,
    fontSize: 16,
    color: colors.text,
    letterSpacing: -0.2,
  },
  subtitle: {
    fontFamily: font.medium,
    fontSize: 10.5,
    color: colors.textFaint,
  },
  closeBtn: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    backgroundColor: colors.surfaceHi,
    borderWidth: 1,
    borderColor: colors.hairline,
  },
  optionRow: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    justifyContent: 'space-between' as const,
    gap: 10,
  },
  optionLabel: {
    fontFamily: font.semi,
    fontSize: 10,
    letterSpacing: 1,
    textTransform: 'uppercase' as const,
    color: colors.textFaint,
  },
  optionSub: {
    marginTop: 2,
    fontFamily: font.regular,
    fontSize: 10.5,
    color: colors.textFaint,
  },
  skipText: {
    flex: 1,
    minWidth: 0,
  },
  chipRow: {
    flexDirection: 'row' as const,
    gap: 6,
    flexShrink: 1,
    flexWrap: 'wrap' as const,
    justifyContent: 'flex-end' as const,
  },
  chip: {
    paddingHorizontal: 11,
    paddingVertical: 5.5,
    borderRadius: 999,
    backgroundColor: colors.surfaceHi,
    borderWidth: 1,
    borderColor: colors.hairline,
  },
  chipOn: {
    backgroundColor: colors.accentSoft,
    borderColor: colors.accentBorder,
  },
  chipText: {
    fontFamily: font.semi,
    fontSize: 10.5,
    color: colors.textDim,
  },
  chipTextOn: {
    color: colors.accentHi,
  },
  rangeBlock: {
    gap: 9,
  },
  rangeRow: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 9,
  },
  rangeInput: {
    flex: 1,
    minWidth: 0,
    height: 40,
    borderRadius: 12,
    backgroundColor: colors.surfaceHi,
    borderWidth: 1,
    borderColor: colors.hairline,
    paddingHorizontal: 12,
    fontFamily: font.semi,
    fontSize: 13,
    color: colors.text,
    textAlign: 'center' as const,
    paddingVertical: 0,
  },
  rangeDash: {
    fontFamily: font.semi,
    fontSize: 13,
    color: colors.textFaint,
  },
  summary: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 10,
    backgroundColor: colors.bgElevated,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: colors.hairline,
    paddingHorizontal: 13,
    paddingVertical: 11,
  },
  summaryText: {
    flex: 1,
    minWidth: 0,
    gap: 1,
  },
  summaryMain: {
    fontFamily: font.semi,
    fontSize: 12,
    color: colors.text,
    letterSpacing: 0.1,
  },
  summarySub: {
    fontFamily: font.medium,
    fontSize: 10,
    color: colors.textFaint,
  },
  cta: {
    height: 48,
    borderRadius: 14,
    overflow: 'hidden' as const,
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    gap: 8,
    backgroundColor: colors.accent,
  },
  ctaOff: {
    backgroundColor: colors.surfaceHi,
    borderWidth: 1,
    borderColor: colors.hairline,
  },
  ctaText: {
    fontFamily: font.displayBold,
    fontSize: 13.5,
    color: colors.onAccent,
    letterSpacing: 0.1,
  },
  ctaTextOff: {
    color: colors.textFaint,
  },
  webNote: {
    fontFamily: font.medium,
    fontSize: 10,
    color: colors.textFaint,
    textAlign: 'center' as const,
  },
});