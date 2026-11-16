import { Pressable, StyleSheet } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';
import { Ionicons } from '@expo/vector-icons';
import { BlurView } from 'expo-blur';
import type { Palette } from '../theme';
import { usePrefs, useThemedStyles } from '../store/prefs';

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

interface Props {
  icon: keyof typeof Ionicons.glyphMap;
  onPress: () => void;
  size?: number;
  label: string;
}

export function GlassButton({ icon, onPress, size = 38, label }: Props) {
  const { colors } = usePrefs();
  const styles = useThemedStyles(makeStyles);
  const scale = useSharedValue(1);
  const style = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));
  return (
    <AnimatedPressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      onPressIn={() => (scale.value = withSpring(0.88, { damping: 15, stiffness: 300 }))}
      onPressOut={() => (scale.value = withSpring(1, { damping: 15, stiffness: 300 }))}
      style={[styles.base, { width: size, height: size, borderRadius: size / 2 }, style]}
    >
      <BlurView intensity={35} tint={colors.blurTint} style={StyleSheet.absoluteFill} />
      <Ionicons name={icon} size={size * 0.47} color={colors.text} />
    </AnimatedPressable>
  );
}

const makeStyles = (colors: Palette) => ({
  base: {
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    overflow: 'hidden' as const,
    backgroundColor: colors.glass,
    borderWidth: 1,
    borderColor: colors.hairline,
  },
});