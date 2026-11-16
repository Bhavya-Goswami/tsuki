import { useEffect, useId } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated, { Easing, useAnimatedProps, useSharedValue, withTiming } from 'react-native-reanimated';
import Svg, { Circle, Defs, LinearGradient, Stop } from 'react-native-svg';
import { font, type Palette } from '../theme';
import { usePrefs, useThemedStyles } from '../store/prefs';
import { formatScore } from '../utils/text';

const AnimatedCircle = Animated.createAnimatedComponent(Circle);

interface Props {
  /** AniList score, 0–100. */
  score: number | null;
  size?: number;
  stroke?: number;
}

export function ScoreRing({ score, size = 44, stroke = 3.5 }: Props) {
  const { colors, prefs } = usePrefs();
  const styles = useThemedStyles(makeStyles);
  const gradientId = useId();
  const progress = useSharedValue(0);
  const r = (size - stroke) / 2;
  const circumference = 2 * Math.PI * r;

  useEffect(() => {
    progress.value = 0;
    progress.value = withTiming((score ?? 0) / 100, {
      duration: prefs.reduceMotion ? 0 : 950,
      easing: Easing.out(Easing.cubic),
    });
  }, [score, progress, prefs.reduceMotion]);

  const animatedProps = useAnimatedProps(() => ({
    strokeDashoffset: circumference * (1 - progress.value),
  }));

  const label = formatScore(score);
  if (!label) return null;

  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      <Svg
        width={size}
        height={size}
        style={[StyleSheet.absoluteFill, { transform: [{ rotate: '-90deg' }] }]}
      >
        <Defs>
          <LinearGradient id={gradientId} x1="0" y1="0" x2="1" y2="1">
            <Stop offset="0" stopColor={colors.gold} />
            <Stop offset="1" stopColor={colors.accent} />
          </LinearGradient>
        </Defs>
        <Circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          stroke={colors.hairlineHi}
          strokeWidth={stroke}
          fill="none"
        />
        <AnimatedCircle
          cx={size / 2}
          cy={size / 2}
          r={r}
          stroke={`url(#${gradientId})`}
          strokeWidth={stroke}
          strokeLinecap="round"
          fill="none"
          strokeDasharray={circumference}
          animatedProps={animatedProps}
        />
      </Svg>
      <Text style={[styles.label, { fontSize: size * 0.29 }]}>{label}</Text>
    </View>
  );
}

const makeStyles = (colors: Palette) => ({
  label: {
    fontFamily: font.displayBold,
    color: colors.text,
    letterSpacing: -0.3,
  },
});