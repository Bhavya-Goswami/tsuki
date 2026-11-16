import { memo, useEffect } from 'react';
import { Text, View } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withRepeat, withTiming } from 'react-native-reanimated';
import { font, type Palette } from '../theme';
import { usePrefs, useThemedStyles } from '../store/prefs';

export function PulseDot({ color, size = 6 }: { color: string; size?: number }) {
  const { prefs } = usePrefs();
  const pulse = useSharedValue(0);

  useEffect(() => {
    if (prefs.reduceMotion) {
      pulse.value = 0;
      return;
    }
    pulse.value = withRepeat(
      withTiming(1, { duration: 1500, easing: Easing.out(Easing.quad) }),
      -1,
      false
    );
  }, [pulse, prefs.reduceMotion]);

  const ringStyle = useAnimatedStyle(() => ({
    opacity: 0.55 * (1 - pulse.value),
    transform: [{ scale: 1 + pulse.value * 1.7 }],
  }));

  return (
    <View style={{ width: size, height: size }}>
      <Animated.View
        style={[
          {
            position: 'absolute',
            top: 0,
            left: 0,
            width: size,
            height: size,
            borderRadius: size / 2,
            backgroundColor: color,
          },
          ringStyle,
        ]}
      />
      <View style={{ flex: 1, borderRadius: size / 2, backgroundColor: color }} />
    </View>
  );
}

interface ChipProps {
  status: string | null;
  small?: boolean;
}

/** Live-status pill; renders nothing for finished/unknown titles. */
export const StatusChip = memo(function StatusChip({ status, small = false }: ChipProps) {
  const { colors } = usePrefs();
  const styles = useThemedStyles(makeStyles);
  const meta =
    status === 'RELEASING'
      ? { label: 'Airing', color: colors.success, live: true }
      : status === 'NOT_YET_RELEASED'
        ? { label: 'Soon', color: colors.violet, live: false }
        : null;
  if (!meta) return null;
  return (
    <View style={[styles.chip, small && styles.chipSmall]}>
      {/* Small chips sit on every grid card — a pulse per card meant 100+ loops. */}
      {meta.live && !small ? (
        <PulseDot color={meta.color} size={6} />
      ) : (
        <View style={[styles.staticDot, { backgroundColor: meta.color }, small && { width: 5, height: 5, borderRadius: 2.5 }]} />
      )}
      <Text style={[styles.text, { color: meta.color }, small && styles.textSmall]}>{meta.label}</Text>
    </View>
  );
});

// Sits over poster art in every theme — stays dark with white-friendly borders.
const makeStyles = (_colors: Palette) => ({
  chip: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 6,
    paddingHorizontal: 9,
    paddingVertical: 4.5,
    borderRadius: 999,
    overflow: 'hidden' as const,
    backgroundColor: 'rgba(5,5,10,0.62)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.14)',
  },
  chipSmall: {
    gap: 4.5,
    paddingHorizontal: 7,
    paddingVertical: 3,
  },
  staticDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  text: {
    fontFamily: font.semi,
    fontSize: 10,
    letterSpacing: 0.5,
    textTransform: 'uppercase' as const,
  },
  textSmall: {
    fontSize: 8.5,
    letterSpacing: 0.4,
  },
});