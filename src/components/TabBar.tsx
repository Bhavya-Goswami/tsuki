import { useEffect, useRef } from 'react';
import { Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';
import Animated, {
  Extrapolation,
  interpolate,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  type SharedValue,
} from 'react-native-reanimated';
import { BlurView } from 'expo-blur';
import { Ionicons } from '@expo/vector-icons';
import type { BottomTabBarProps } from 'expo-router/tabs';
import { font, type Palette } from '../theme';
import { usePrefs, useThemedStyles } from '../store/prefs';
import { haptic } from '../utils/haptics';

const TAB_META: Record<string, { label: string; icon: keyof typeof Ionicons.glyphMap; iconOutline: keyof typeof Ionicons.glyphMap }> = {
  index: { label: 'Home', icon: 'home', iconOutline: 'home-outline' },
  search: { label: 'Search', icon: 'search', iconOutline: 'search-outline' },
  list: { label: 'My List', icon: 'bookmark', iconOutline: 'bookmark-outline' },
  downloads: { label: 'Saved', icon: 'download', iconOutline: 'download-outline' },
  settings: { label: 'Settings', icon: 'settings', iconOutline: 'settings-outline' },
};

function TabItem({
  pos,
  index,
  meta,
  focused,
  showLabel,
  onPress,
}: {
  pos: SharedValue<number>;
  index: number;
  meta: { label: string; icon: keyof typeof Ionicons.glyphMap; iconOutline: keyof typeof Ionicons.glyphMap };
  focused: boolean;
  showLabel: boolean;
  onPress: () => void;
}) {
  const { colors } = usePrefs();
  const styles = useThemedStyles(makeStyles);
  // Crossfade outline->filled by opacity; animating the Icon color prop would
  // call setNativeProps, which @expo/vector-icons does not implement on web.
  const fillOpacity = useAnimatedStyle(() => {
    const d = Math.abs(pos.value - index);
    return { opacity: interpolate(d, [0, 0.6], [1, 0], Extrapolation.CLAMP) };
  });
  const iconScale = useAnimatedStyle(() => {
    const d = Math.abs(pos.value - index);
    return { transform: [{ scale: interpolate(d, [0, 1], [1.14, 1], Extrapolation.CLAMP) }] };
  });
  const labelStyle = useAnimatedStyle(() => {
    const d = Math.abs(pos.value - index);
    return { opacity: interpolate(d, [0, 0.6], [1, 0.62], Extrapolation.CLAMP) };
  });

  return (
    <Pressable
      accessibilityRole="tab"
      accessibilityState={{ selected: focused }}
      accessibilityLabel={meta.label}
      onPress={onPress}
      style={styles.tab}
    >
      <Animated.View style={[styles.iconBox, iconScale]}>
        <Ionicons name={meta.iconOutline} size={21} color={colors.textFaint} />
        <Animated.View style={[StyleSheet.absoluteFill, styles.iconCenter, fillOpacity]}>
          <Ionicons name={meta.icon} size={21} color={colors.accent} />
        </Animated.View>
      </Animated.View>
      {showLabel && (
        <Animated.Text style={[styles.label, focused && styles.labelActive, labelStyle]}>{meta.label}</Animated.Text>
      )}
    </Pressable>
  );
}

export function TabBar({ state, emitter, navigateToTab, insets }: BottomTabBarProps) {
  const { colors, prefs } = usePrefs();
  const styles = useThemedStyles(makeStyles);
  const { width } = useWindowDimensions();
  const barW = Math.min(width - 40, 400);
  const itemW = barW / state.routes.length;
  const pos = useSharedValue(state.index);
  const mounted = useRef(false);

  useEffect(() => {
    if (!mounted.current) {
      mounted.current = true;
      pos.value = state.index;
      return;
    }
    pos.value = withSpring(state.index, { damping: 21, stiffness: 260, mass: 0.85 });
  }, [state.index, pos]);

  const indicatorStyle = useAnimatedStyle(
    () => ({ transform: [{ translateX: pos.value * itemW + 7 }] }),
    [itemW]
  );

  return (
    <View style={[styles.wrap, { bottom: insets.bottom + 12, width: barW, height: prefs.tabLabels ? 62 : 52 }]}>
      <BlurView intensity={70} tint={colors.blurTint} style={StyleSheet.absoluteFill} />
      <Animated.View testID="tab-indicator" style={[styles.indicator, { width: itemW - 14, height: prefs.tabLabels ? 44 : 38 }, indicatorStyle]} />
      {state.routes.map((route, i) => {
        const focused = i === state.index;
        const meta = TAB_META[route.name] ?? { label: route.name, icon: 'ellipse', iconOutline: 'ellipse-outline' };
        const onPress = () => {
          const event = emitter.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
          if (!focused && !event.defaultPrevented) {
            navigateToTab(route.key);
          }
          haptic('select');
        };
        return <TabItem key={route.key} pos={pos} index={i} meta={meta} focused={focused} showLabel={prefs.tabLabels} onPress={onPress} />;
      })}
    </View>
  );
}

const makeStyles = (colors: Palette) => ({
  wrap: {
    position: 'absolute' as const,
    alignSelf: 'center' as const,
    height: 62,
    borderRadius: 31,
    overflow: 'hidden' as const,
    flexDirection: 'row' as const,
    backgroundColor: colors.glass,
    borderWidth: 1,
    borderColor: colors.hairline,
    boxShadow: `0px 14px 34px ${colors.shadow}`,
  },
  indicator: {
    position: 'absolute' as const,
    left: 0,
    top: 7,
    height: 44,
    borderRadius: 22,
    backgroundColor: colors.accentSoft,
    borderWidth: 1,
    borderColor: colors.accentBorder,
  },
  tab: {
    flex: 1,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    gap: 2.5,
  },
  iconBox: {
    width: 21,
    height: 21,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
  },
  iconCenter: {
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
  },
  label: {
    fontFamily: font.medium,
    fontSize: 9.5,
    letterSpacing: 0.2,
    color: colors.textFaint,
  },
  labelActive: {
    color: colors.text,
  },
});