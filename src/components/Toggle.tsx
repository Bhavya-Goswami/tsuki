import { useEffect } from 'react';
import { Pressable } from 'react-native';
import Animated, { interpolateColor, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { type Palette } from '../theme';
import { usePrefs, useThemedStyles } from '../store/prefs';

/** RN's Switch ignores thumbColor on web (Material teal thumb), so the toggle is drawn here. */
export function Toggle({ label, value, onChange }: { label: string; value: boolean; onChange: (v: boolean) => void }) {
  const { colors, prefs } = usePrefs();
  const styles = useThemedStyles(makeStyles);
  const x = useSharedValue(value ? 1 : 0);

  useEffect(() => {
    x.value = withTiming(value ? 1 : 0, { duration: prefs.reduceMotion ? 0 : 190 });
  }, [value, prefs.reduceMotion, x]);

  const trackStyle = useAnimatedStyle(() => ({
    backgroundColor: interpolateColor(x.value, [0, 1], [colors.surfaceHi, colors.accent]),
  }));
  const thumbStyle = useAnimatedStyle(() => ({ transform: [{ translateX: x.value * 18 }] }));

  return (
    <Pressable
      accessibilityRole="switch"
      accessibilityLabel={label}
      accessibilityState={{ checked: value }}
      hitSlop={6}
      onPress={() => onChange(!value)}
      style={styles.hit}
    >
      <Animated.View style={[styles.track, trackStyle]}>
        <Animated.View style={[styles.thumb, thumbStyle]} />
      </Animated.View>
    </Pressable>
  );
}

const makeStyles = (colors: Palette) => ({
  hit: {
    padding: 2,
  },
  track: {
    width: 46,
    height: 28,
    borderRadius: 14,
    justifyContent: 'center' as const,
    borderWidth: 1,
    borderColor: colors.hairline,
  },
  thumb: {
    width: 22,
    height: 22,
    borderRadius: 11,
    marginLeft: 2,
    backgroundColor: colors.white,
    boxShadow: '0px 1px 5px rgba(0,0,0,0.28)',
  },
});