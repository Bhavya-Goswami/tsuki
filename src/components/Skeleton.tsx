import { useEffect } from 'react';
import { StyleSheet, useWindowDimensions, View } from 'react-native';
import Animated, { Easing, makeMutable, useAnimatedStyle, withRepeat, withTiming } from 'react-native-reanimated';
import { LinearGradient } from 'expo-linear-gradient';
import { gutter, radius, type Palette } from '../theme';
import { CARD_SCALE, usePrefs, useThemedStyles } from '../store/prefs';

const SWEEP_WIDTH = 180;
const CYCLE_MS = 1450;

// One driver for every skeleton on screen: a per-tile withRepeat meant 100+
// concurrent UI-thread animations on the episode grid.
const sweepX = makeMutable(-SWEEP_WIDTH);
let sweepUsers = 0;

function retainSweep() {
  sweepUsers += 1;
  if (sweepUsers === 1) {
    sweepX.value = -SWEEP_WIDTH;
    sweepX.value = withRepeat(
      withTiming(760, { duration: CYCLE_MS, easing: Easing.inOut(Easing.quad) }),
      -1,
      false
    );
  }
}

function releaseSweep() {
  sweepUsers = Math.max(0, sweepUsers - 1);
  if (sweepUsers === 0) sweepX.value = -SWEEP_WIDTH;
}

function useSweep(animate: boolean) {
  useEffect(() => {
    if (!animate) return;
    retainSweep();
    return releaseSweep;
  }, [animate]);
  return useAnimatedStyle(() => ({ transform: [{ translateX: animate ? sweepX.value : -SWEEP_WIDTH }] }));
}

export function Shimmer({ style, borderRadius = 10 }: { style?: object; borderRadius?: number }) {
  const { colors, prefs } = usePrefs();
  const styles = useThemedStyles(makeStyles);
  const sweep = useSweep(!prefs.reduceMotion);
  return (
    <View style={[{ backgroundColor: colors.surface, overflow: 'hidden', borderRadius }, style]}>
      <Animated.View style={[styles.sweep, sweep]} pointerEvents="none">
        <LinearGradient
          colors={['transparent', colors.shimmerSweep, 'transparent']}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 0 }}
          style={StyleSheet.absoluteFill}
        />
      </Animated.View>
    </View>
  );
}

/** Dense tile grid: flat tiles under a single sweep, so 100 tiles cost one animation. */
export function ShimmerGrid({
  count,
  columns,
  tileSize,
  gap = 5,
  borderRadius = 10,
}: {
  count: number;
  columns: number;
  tileSize?: number;
  gap?: number;
  borderRadius?: number;
}) {
  const { colors, prefs } = usePrefs();
  const styles = useThemedStyles(makeStyles);
  const sweep = useSweep(!prefs.reduceMotion);
  const rows = Math.max(1, Math.ceil(count / columns));
  return (
    <View style={styles.gridWrap}>
      <View style={[styles.gridRow, tileSize ? { gap } : null]}>
        {Array.from({ length: rows * columns }, (_, i) =>
          tileSize ? (
            <View key={i} style={{ width: tileSize, height: tileSize, borderRadius, backgroundColor: colors.surface }} />
          ) : (
            <View key={i} style={{ width: `${100 / columns}%`, padding: gap / 2 }}>
              <View style={{ aspectRatio: 1, borderRadius, backgroundColor: colors.surface }} />
            </View>
          )
        )}
      </View>
      <Animated.View style={[styles.sweep, styles.sweepWide, sweep]} pointerEvents="none">
        <LinearGradient
          colors={['transparent', colors.shimmerSweep, 'transparent']}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 0 }}
          style={StyleSheet.absoluteFill}
        />
      </Animated.View>
    </View>
  );
}

export function HomeSkeleton() {
  const { prefs } = usePrefs();
  const styles = useThemedStyles(makeStyles);
  const { width: winW, height: winH } = useWindowDimensions();
  const width = Math.min(winW, 560);
  const heroH = Math.min(Math.max(width * 1.16, Math.min(430, winH * 0.58)), 560);
  const cardW = 124 * CARD_SCALE[prefs.cardSize];
  return (
    <View>
      <Shimmer style={{ width: '100%', height: heroH }} borderRadius={0} />
      {[0, 1].map((row) => (
        <View key={row} style={{ marginTop: row === 0 ? 26 : 32 }}>
          <Shimmer style={styles.headerBar} />
          <View style={styles.row}>
            {[0, 1, 2, 3].map((i) => (
              <View key={i}>
                <Shimmer style={{ width: cardW, height: cardW * 1.45 }} borderRadius={radius.card} />
                <Shimmer style={styles.titleBar} />
              </View>
            ))}
          </View>
        </View>
      ))}
    </View>
  );
}

const makeStyles = (_colors: Palette) => ({
  sweep: {
    position: 'absolute' as const,
    top: 0,
    bottom: 0,
    width: SWEEP_WIDTH,
  },
  sweepWide: {
    width: SWEEP_WIDTH * 1.7,
  },
  gridWrap: {
    overflow: 'hidden' as const,
  },
  gridRow: {
    flexDirection: 'row' as const,
    flexWrap: 'wrap' as const,
  },
  headerBar: {
    width: 150,
    height: 16,
    marginLeft: gutter,
    marginBottom: 14,
    borderRadius: 6,
  },
  row: {
    flexDirection: 'row' as const,
    gap: 12,
    paddingHorizontal: gutter,
  },
  titleBar: {
    width: 84,
    height: 10,
    marginTop: 9,
    borderRadius: 5,
  },
});