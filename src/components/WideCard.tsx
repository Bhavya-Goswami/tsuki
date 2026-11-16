import { memo, useCallback } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import type { Anime } from '../api/types';
import { font, type Palette } from '../theme';
import { useThemedStyles } from '../store/prefs';
import { haptic } from '../utils/haptics';
import { formatFormat } from '../utils/text';
import { MoonMark } from './MoonMark';
import { ScoreRing } from './ScoreRing';
import { StatusChip } from './StatusChip';

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

interface Props {
  item: Anime;
  width?: number;
  onPress: (item: Anime) => void;
}

/** Landscape editorial card — banner art, score ring, title over a scrim. */
export const WideCard = memo(function WideCard({ item, width = 300, onPress }: Props) {
  const styles = useThemedStyles(makeStyles);
  const scale = useSharedValue(1);
  const animStyle = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));
  const height = Math.round(width * 0.56);
  const meta = [formatFormat(item.format), item.episodes ? `${item.episodes} eps` : null]
    .filter(Boolean)
    .join(' · ');
  const handlePress = useCallback(() => {
    haptic('select');
    onPress(item);
  }, [onPress, item]);
  const pressIn = useCallback(() => {
    scale.value = withSpring(0.96, { damping: 17, stiffness: 300 });
  }, [scale]);
  const pressOut = useCallback(() => {
    scale.value = withSpring(1, { damping: 17, stiffness: 300 });
  }, [scale]);

  return (
    <AnimatedPressable
      accessibilityRole="button"
      accessibilityLabel={item.title}
      onPress={handlePress}
      onPressIn={pressIn}
      onPressOut={pressOut}
      style={[{ width, height }, styles.card, animStyle]}
    >
      {item.banner || item.poster ? (
        <Image
          source={{ uri: item.banner ?? item.poster ?? undefined }}
          style={StyleSheet.absoluteFill}
          contentFit="cover"
          transition={300}
          cachePolicy="memory-disk"
          recyclingKey={`wide-${item.malId}`}
        />
      ) : (
        <View style={styles.fallback}>
          <MoonMark size={30} dim />
        </View>
      )}
      {/* Scrim over art stays dark with white text in every theme. */}
      <LinearGradient
        colors={['rgba(7,7,12,0.05)', 'rgba(7,7,12,0.55)', 'rgba(7,7,12,0.92)']}
        locations={[0.3, 0.68, 1]}
        style={StyleSheet.absoluteFill}
        pointerEvents="none"
      />
      <View style={styles.topRow} pointerEvents="none">
        <StatusChip status={item.status} small />
        {item.score ? (
          <View style={styles.ringWrap}>
            <ScoreRing score={item.score} size={40} stroke={3} />
          </View>
        ) : null}
      </View>
      <View style={styles.bottom} pointerEvents="none">
        <Text style={styles.title} numberOfLines={2}>
          {item.title}
        </Text>
        {!!meta && <Text style={styles.meta} numberOfLines={1}>{meta}</Text>}
      </View>
      <View style={styles.border} pointerEvents="none" />
    </AnimatedPressable>
  );
});

const makeStyles = (colors: Palette) => ({
  card: {
    borderRadius: 18,
    overflow: 'hidden' as const,
    backgroundColor: colors.surface,
  },
  fallback: {
    flex: 1,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    backgroundColor: colors.surfaceHi,
  },
  topRow: {
    position: 'absolute' as const,
    top: 10,
    left: 10,
    right: 10,
    flexDirection: 'row' as const,
    justifyContent: 'space-between' as const,
    alignItems: 'flex-start' as const,
  },
  ringWrap: {
    borderRadius: 999,
    overflow: 'hidden' as const,
    backgroundColor: colors.glass,
    padding: 2,
  },
  bottom: {
    position: 'absolute' as const,
    left: 14,
    right: 14,
    bottom: 12,
  },
  title: {
    fontFamily: font.displayBold,
    fontSize: 16,
    lineHeight: 21,
    color: colors.white,
    letterSpacing: -0.2,
    textShadowColor: 'rgba(0,0,0,0.6)',
    textShadowRadius: 8,
    textShadowOffset: { width: 0, height: 1 },
  },
  meta: {
    marginTop: 4,
    fontFamily: font.medium,
    fontSize: 10.5,
    letterSpacing: 0.3,
    color: 'rgba(255,255,255,0.72)',
  },
  border: {
    ...StyleSheet.absoluteFill,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: colors.hairline,
  },
});