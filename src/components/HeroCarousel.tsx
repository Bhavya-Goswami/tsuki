import { useCallback, useEffect, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View, type ScrollViewInstance } from 'react-native';
import Animated, {
  Easing,
  Extrapolation,
  FadeInUp,
  interpolate,
  useAnimatedProps,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { BlurView } from 'expo-blur';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { Anime } from '../api/types';
import { useMyList } from '../store/mylist';
import { font, gutter, type Palette } from '../theme';
import { usePrefs, useThemedStyles } from '../store/prefs';
import { haptic } from '../utils/haptics';
import { formatFormat } from '../utils/text';
import { ScoreRing } from './ScoreRing';
import { StatusChip } from './StatusChip';

const AUTO_MS = 7000;
const AnimatedBlur = Animated.createAnimatedComponent(BlurView);

interface Props {
  items: Anime[];
  scrollY: SharedValue<number>;
  onSelect: (item: Anime) => void;
  onPlay?: (item: Anime) => void;
}

export function HeroCarousel({ items, scrollY, onSelect, onPlay }: Props) {
  const { colors, prefs } = usePrefs();
  const styles = useThemedStyles(makeStyles);
  const { width: winW, height: winH } = useWindowDimensions();
  const width = Math.min(winW, 560);
  const height = Math.min(Math.max(width * 1.3, 470), Math.min(620, winH * 0.74));
  const insets = useSafeAreaInsets();
  const [index, setIndex] = useState(0);
  const pagerRef = useRef<ScrollViewInstance>(null);
  const progress = useSharedValue(0);
  const kenBurns = useSharedValue(1);
  const { has, toggle } = useMyList();

  useEffect(() => {
    if (items.length < 2 || !prefs.heroAutoplay) {
      progress.value = 1;
      kenBurns.value = 1;
      return;
    }
    progress.value = 0;
    progress.value = prefs.reduceMotion ? 1 : withTiming(1, { duration: AUTO_MS, easing: Easing.linear });
    kenBurns.value = 1;
    if (!prefs.reduceMotion) {
      kenBurns.value = withTiming(1.08, { duration: AUTO_MS + 2000, easing: Easing.out(Easing.quad) });
    }
    const timer = setTimeout(() => {
      const next = (index + 1) % items.length;
      pagerRef.current?.scrollTo({ x: next * width, animated: !prefs.reduceMotion });
      setIndex(next);
    }, AUTO_MS);
    return () => clearTimeout(timer);
  }, [index, items.length, width, progress, kenBurns, prefs.heroAutoplay, prefs.reduceMotion]);

  // No vertical translate: the hero scrolls with the page so its faded bottom
  // edge always meets the content seamlessly. Depth comes from blur + scale.
  const imageStyle = useAnimatedStyle(() => ({
    transform: [
      { scale: interpolate(scrollY.value, [0, height], [1, 1.06], Extrapolation.CLAMP) },
    ],
  }));

  const blurProps = useAnimatedProps(() => ({
    intensity: interpolate(scrollY.value, [0, height * 0.7], [0, 26], Extrapolation.CLAMP),
  }));

  const contentFade = useAnimatedStyle(() => ({
    opacity: interpolate(scrollY.value, [0, height * 0.5], [1, 0], Extrapolation.CLAMP),
    transform: [{ translateY: interpolate(scrollY.value, [0, height * 0.5], [0, 26], Extrapolation.CLAMP) }],
  }));

  const kenBurnsStyle = useAnimatedStyle(() => ({ transform: [{ scale: kenBurns.value }] }));
  const fillStyle = useAnimatedStyle(() => ({ width: `${progress.value * 100}%` }));

  const onMomentumEnd = useCallback(
    (e: { nativeEvent: { contentOffset: { x: number } } }) => {
      const i = Math.round(e.nativeEvent.contentOffset.x / width);
      if (i !== index && i >= 0 && i < items.length) setIndex(i);
    },
    [index, items.length, width]
  );

  if (!items.length) return null;
  const active = items[Math.min(index, items.length - 1)];
  const inList = has(active.malId);
  const meta = [
    formatFormat(active.format),
    active.episodes ? `${active.episodes} eps` : null,
    active.seasonYear ? String(active.seasonYear) : null,
  ].filter(Boolean);

  return (
    <View style={[{ height, width: '100%', backgroundColor: colors.bg, overflow: 'hidden' }]}>
      <Animated.View style={[StyleSheet.absoluteFill, imageStyle]}>
        <ScrollView
          ref={pagerRef}
          horizontal
          pagingEnabled
          showsHorizontalScrollIndicator={false}
          onMomentumScrollEnd={onMomentumEnd}
          scrollEventThrottle={16}
          style={StyleSheet.absoluteFill}
          contentContainerStyle={{ width: width * items.length }}
        >
          {items.map((item, i) => (
            <View key={item.malId} style={{ width, height }}>
              <Animated.View style={[StyleSheet.absoluteFill, i === index && kenBurnsStyle]}>
                <Image
                  source={{ uri: item.poster ?? item.banner ?? undefined }}
                  style={StyleSheet.absoluteFill}
                  contentFit="cover"
                  transition={420}
                  cachePolicy="memory-disk"
                  recyclingKey={`hero-${item.malId}`}
                />
              </Animated.View>
            </View>
          ))}
        </ScrollView>
      </Animated.View>

      <AnimatedBlur intensity={0} tint={colors.blurTint} animatedProps={blurProps} style={StyleSheet.absoluteFill} pointerEvents="none" />

      <LinearGradient
        colors={[`rgba(${colors.bgRgb},0.55)`, `rgba(${colors.bgRgb},0)`]}
        style={styles.topScrim}
        pointerEvents="none"
      />
      <LinearGradient
        colors={[`rgba(${colors.bgRgb},0)`, `rgba(${colors.bgRgb},0.5)`, `rgba(${colors.bgRgb},0.88)`, colors.bg]}
        locations={[0, 0.42, 0.74, 1]}
        style={styles.bottomScrim}
        pointerEvents="none"
      />

      <View style={[styles.dashes, { top: insets.top + 64 }]} pointerEvents="none">
        <Text style={styles.counter}>{String(index + 1).padStart(2, '0')}</Text>
        {items.map((_, i) => (
          <View key={i} style={[styles.dash, i === index && styles.dashActive]}>
            {i === index && <Animated.View style={[styles.dashFill, fillStyle]} />}
          </View>
        ))}
      </View>

      <Animated.View style={[styles.content, contentFade]} pointerEvents="box-none">
        <Animated.View key={active.malId} entering={prefs.reduceMotion ? undefined : FadeInUp.duration(460).springify().damping(20)}>
          <Pressable onPress={() => onSelect(active)} accessibilityRole="button" accessibilityLabel={`Details for ${active.title}`}>
            <View style={styles.kicker}>
              <LinearGradient
                colors={[colors.accentHi, colors.violet]}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 0 }}
                style={styles.kickerDash}
              />
              <Text style={styles.kickerText}>Tsuki Spotlight</Text>
            </View>
            <View style={styles.metaRow}>
              <StatusChip status={active.status} />
              {!!meta.length && <Text style={styles.metaText}>{meta.join('  ·  ')}</Text>}
            </View>
            <View style={styles.titleRow}>
              <Text style={styles.title} numberOfLines={2}>
                {active.title}
              </Text>
              {active.score ? (
                <View style={styles.heroRing}>
                  <ScoreRing score={active.score} size={48} stroke={3.5} />
                </View>
              ) : null}
            </View>
            <LinearGradient
              colors={[colors.accentHi, colors.violet]}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 0 }}
              style={styles.underline}
            />
            {!!active.genres.length && (
              <View style={styles.genres}>
                {active.genres.slice(0, 3).map((g) => (
                  <View key={g} style={styles.genreChip}>
                    <Text style={styles.genreText}>{g}</Text>
                  </View>
                ))}
              </View>
            )}
            {!!active.synopsis && (
              <Text style={styles.synopsis} numberOfLines={2}>
                {active.synopsis}
              </Text>
            )}
          </Pressable>
          <View style={styles.buttons}>
            {!!onPlay && active.status !== 'Not yet aired' && (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`Play ${active.title}`}
                style={({ pressed }) => [styles.primaryBtn, pressed && styles.pressed]}
                onPress={() => {
                  haptic('light');
                  onPlay(active);
                }}
              >
                <Ionicons name="play" size={16} color={colors.ctaText} />
                <Text style={styles.primaryText}>Play</Text>
              </Pressable>
            )}
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Open details for ${active.title}`}
              style={({ pressed }) => [styles.secondaryBtn, pressed && styles.pressed]}
              onPress={() => {
                haptic('light');
                onSelect(active);
              }}
            >
              <BlurView intensity={40} tint={colors.blurTint} style={StyleSheet.absoluteFill} />
              <Ionicons name="information-circle" size={17} color={colors.heroText} />
              <Text style={styles.secondaryText}>Details</Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={inList ? 'Remove from My List' : 'Add to My List'}
              style={({ pressed }) => [styles.iconBtn, pressed && styles.pressed]}
              onPress={() => toggle(active)}
            >
              <BlurView intensity={40} tint={colors.blurTint} style={StyleSheet.absoluteFill} />
              <Ionicons name={inList ? 'checkmark' : 'add'} size={20} color={inList ? colors.accentHi : colors.heroText} />
            </Pressable>
          </View>
        </Animated.View>
      </Animated.View>
    </View>
  );
}

const makeStyles = (colors: Palette) => ({
  topScrim: {
    position: 'absolute' as const,
    top: 0,
    left: 0,
    right: 0,
    height: 150,
  },
  bottomScrim: {
    position: 'absolute' as const,
    left: 0,
    right: 0,
    bottom: 0,
    height: '80%',
  },
  dashes: {
    position: 'absolute' as const,
    right: gutter,
    flexDirection: 'row' as const,
    gap: 5,
    alignItems: 'center' as const,
  },
  counter: {
    fontFamily: font.display,
    fontSize: 11,
    color: colors.heroText,
    letterSpacing: 1,
    marginRight: 5,
    opacity: 0.85,
  },
  dash: {
    width: 14,
    height: 3,
    borderRadius: 2,
    backgroundColor: colors.heroDash,
    overflow: 'hidden' as const,
  },
  dashActive: {
    width: 30,
  },
  dashFill: {
    height: '100%',
    borderRadius: 2,
    backgroundColor: colors.heroText,
  },
  content: {
    position: 'absolute' as const,
    left: 0,
    right: 0,
    bottom: 0,
    paddingHorizontal: gutter,
    paddingBottom: 26,
  },
  kicker: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 8,
    marginBottom: 10,
  },
  kickerDash: {
    width: 22,
    height: 3,
    borderRadius: 2,
  },
  kickerText: {
    fontFamily: font.semi,
    fontSize: 9.5,
    letterSpacing: 2.6,
    textTransform: 'uppercase' as const,
    color: colors.heroTextDim,
  },
  metaRow: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 9,
    marginBottom: 9,
  },
  metaText: {
    fontFamily: font.semi,
    fontSize: 12,
    color: colors.heroText,
    letterSpacing: 0.3,
    opacity: 0.82,
  },
  titleRow: {
    flexDirection: 'row' as const,
    alignItems: 'flex-end' as const,
    gap: 12,
  },
  heroRing: {
    borderRadius: 999,
    backgroundColor: colors.glass,
    padding: 3,
    marginBottom: 2,
    overflow: 'hidden' as const,
  },
  underline: {
    width: 46,
    height: 3.5,
    borderRadius: 2,
    marginTop: 12,
  },
  title: {
    flex: 1,
    fontFamily: font.displayBold,
    fontSize: 30,
    lineHeight: 36,
    color: colors.heroText,
    letterSpacing: -0.4,
    textShadowColor: colors.isLight ? 'rgba(255,255,255,0.55)' : 'rgba(0,0,0,0.55)',
    textShadowRadius: 14,
    textShadowOffset: { width: 0, height: 2 },
  },
  genres: {
    flexDirection: 'row' as const,
    gap: 7,
    marginTop: 11,
    flexWrap: 'wrap' as const,
  },
  genreChip: {
    paddingHorizontal: 10,
    paddingVertical: 4.5,
    borderRadius: 999,
    backgroundColor: colors.heroChipBg,
    borderWidth: 1,
    borderColor: colors.heroChipBorder,
  },
  genreText: {
    fontFamily: font.medium,
    fontSize: 10.5,
    color: colors.heroText,
    letterSpacing: 0.3,
    opacity: 0.88,
  },
  synopsis: {
    marginTop: 11,
    fontFamily: font.regular,
    fontSize: 12.5,
    lineHeight: 18.5,
    color: colors.heroTextDim,
  },
  buttons: {
    flexDirection: 'row' as const,
    gap: 10,
    marginTop: 17,
  },
  primaryBtn: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 7,
    height: 46,
    paddingHorizontal: 24,
    borderRadius: 999,
    backgroundColor: colors.ctaBg,
  },
  primaryText: {
    fontFamily: font.semi,
    fontSize: 14,
    color: colors.ctaText,
    letterSpacing: 0.2,
  },
  secondaryBtn: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 6,
    height: 46,
    paddingHorizontal: 19,
    borderRadius: 999,
    overflow: 'hidden' as const,
    backgroundColor: colors.heroChipBg,
    borderWidth: 1,
    borderColor: colors.heroChipBorder,
  },
  iconBtn: {
    width: 46,
    height: 46,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    borderRadius: 999,
    overflow: 'hidden' as const,
    backgroundColor: colors.heroChipBg,
    borderWidth: 1,
    borderColor: colors.heroChipBorder,
  },
  secondaryText: {
    fontFamily: font.semi,
    fontSize: 13.5,
    color: colors.heroText,
  },
  pressed: {
    opacity: 0.82,
    transform: [{ scale: 0.97 }],
  },
});