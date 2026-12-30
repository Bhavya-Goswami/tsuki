import { memo, useCallback } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';
import { Image } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';
import type { Anime } from '../api/types';
import { font, radius, type Palette } from '../theme';
import { usePrefs, useThemedStyles } from '../store/prefs';
import { haptic } from '../utils/haptics';
import { formatFormat, formatScore, titleEdition } from '../utils/text';
import { MoonMark } from './MoonMark';
import { StatusChip } from './StatusChip';

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

interface Props {
  item: Anime;
  width?: number;
  onPress: (item: Anime) => void;
  showScore?: boolean;
}

export const AnimeCard = memo(function AnimeCard({ item, width = 124, onPress, showScore = false }: Props) {
  const { colors, prefs } = usePrefs();
  const styles = useThemedStyles(makeStyles);
  const scale = useSharedValue(1);
  const animStyle = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));
  const score = formatScore(item.score);
  const meta = [
    titleEdition(item.title),
    formatFormat(item.format),
    item.seasonYear ?? item.startYear,
    item.episodes ? `${item.episodes} eps` : null,
  ].filter(Boolean).join(' · ');
  const handlePress = useCallback(() => {
    haptic('select');
    onPress(item);
  }, [onPress, item]);
  const pressIn = useCallback(() => {
    scale.value = withSpring(0.95, { damping: 16, stiffness: 320 });
  }, [scale]);
  const pressOut = useCallback(() => {
    scale.value = withSpring(1, { damping: 16, stiffness: 320 });
  }, [scale]);

  return (
    <AnimatedPressable
      accessibilityRole="button"
      accessibilityLabel={meta ? `${item.title}. ${meta}` : item.title}
      onPress={handlePress}
      onPressIn={pressIn}
      onPressOut={pressOut}
      style={[{ width }, animStyle]}
    >
      <View style={[styles.cover, { width, height: width * 1.45 }]}>
        {item.poster ? (
          <Image
            source={{ uri: item.poster }}
            style={StyleSheet.absoluteFill}
            contentFit="cover"
            transition={220}
            cachePolicy="memory-disk"
            recyclingKey={String(item.malId)}
          />
        ) : (
          <View style={styles.fallback}>
            <MoonMark size={26} dim />
          </View>
        )}
        <View style={styles.statusBadge}>
          <StatusChip status={item.status} small />
        </View>
        {(showScore || prefs.showScores) && score && (
          <View style={styles.scoreBadge}>
            <Ionicons name="star" size={9} color={colors.gold} />
            <Text style={styles.scoreText}>{score}</Text>
          </View>
        )}
        <View style={styles.coverBorder} pointerEvents="none" />
      </View>
      <Text style={styles.title} numberOfLines={3}>
        {item.title}
      </Text>
      {!!meta && (
        <Text style={styles.meta} numberOfLines={1}>
          {meta}
        </Text>
      )}
    </AnimatedPressable>
  );
});

const makeStyles = (colors: Palette) => ({
  cover: {
    borderRadius: radius.card,
    overflow: 'hidden' as const,
    backgroundColor: colors.surface,
  },
  coverBorder: {
    ...StyleSheet.absoluteFill,
    borderRadius: radius.card,
    borderWidth: 1,
    borderColor: colors.hairline,
  },
  fallback: {
    flex: 1,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    backgroundColor: colors.surface,
  },
  statusBadge: {
    position: 'absolute' as const,
    top: 8,
    left: 8,
  },
  // Over poster art — dark chip with white text in every theme.
  scoreBadge: {
    position: 'absolute' as const,
    top: 8,
    right: 8,
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 3,
    paddingHorizontal: 7,
    paddingVertical: 3.5,
    borderRadius: 999,
    overflow: 'hidden' as const,
    backgroundColor: 'rgba(5,5,10,0.68)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.14)',
  },
  scoreText: {
    fontFamily: font.semi,
    fontSize: 10,
    color: colors.white,
  },
  title: {
    marginTop: 8,
    fontFamily: font.medium,
    fontSize: 12.5,
    lineHeight: 16.5,
    color: colors.textDim,
    letterSpacing: 0.1,
  },
  meta: {
    marginTop: 2,
    fontFamily: font.regular,
    fontSize: 10.5,
    color: colors.textFaint,
  },
});