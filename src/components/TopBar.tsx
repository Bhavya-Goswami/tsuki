import { StyleSheet, Text, View } from 'react-native';
import Animated, { Extrapolation, interpolate, useAnimatedProps, useAnimatedStyle, type SharedValue } from 'react-native-reanimated';
import { BlurView } from 'expo-blur';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import { font, gutter, type Palette } from '../theme';
import { usePrefs, useThemedStyles } from '../store/prefs';
import { MoonMark } from './MoonMark';
import { GlassButton } from './GlassButton';

const AnimatedBlur = Animated.createAnimatedComponent(BlurView);

export function TopBar({ scrollY }: { scrollY: SharedValue<number> }) {
  const insets = useSafeAreaInsets();
  const { colors } = usePrefs();
  const styles = useThemedStyles(makeStyles);
  const bgStyle = useAnimatedStyle(() => ({
    opacity: interpolate(scrollY.value, [0, 90], [0, 1], Extrapolation.CLAMP),
  }));
  const blurProps = useAnimatedProps(() => ({
    intensity: interpolate(scrollY.value, [0, 90], [0, 50], Extrapolation.CLAMP),
  }));

  return (
    <View style={[styles.wrap, { paddingTop: insets.top + 10 }]} pointerEvents="box-none">
      <Animated.View style={[StyleSheet.absoluteFill, styles.bg, bgStyle]} pointerEvents="none">
        <AnimatedBlur intensity={0} tint={colors.blurTint} animatedProps={blurProps} style={StyleSheet.absoluteFill} />
        <View style={styles.hairline} />
      </Animated.View>
      <View style={styles.row}>
        <View style={styles.brand}>
          <MoonMark size={21} />
          <Text style={styles.brandText}>TSUKI</Text>
        </View>
        <View style={styles.actions}>
          <GlassButton icon="search" label="Search" onPress={() => router.push('/search')} />
          <GlassButton icon="person" label="Profile and settings" onPress={() => router.push('/settings')} />
        </View>
      </View>
    </View>
  );
}

const makeStyles = (colors: Palette) => ({
  wrap: {
    position: 'absolute' as const,
    top: 0,
    left: 0,
    right: 0,
    zIndex: 20,
  },
  bg: {
    backgroundColor: colors.glass,
  },
  hairline: {
    position: 'absolute' as const,
    bottom: 0,
    left: 0,
    right: 0,
    height: 1,
    backgroundColor: colors.hairline,
  },
  row: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    justifyContent: 'space-between' as const,
    paddingHorizontal: gutter,
    paddingBottom: 10,
  },
  brand: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 9,
  },
  brandText: {
    fontFamily: font.displayBold,
    fontSize: 15,
    letterSpacing: 4,
    color: colors.text,
  },
  actions: {
    flexDirection: 'row' as const,
    gap: 10,
  },
});