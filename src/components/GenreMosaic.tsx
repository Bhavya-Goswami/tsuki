import { Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import Animated, { FadeInDown, useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { desaturateHex, font, gutter, type Palette } from '../theme';
import { usePrefs, useThemedStyles } from '../store/prefs';
import { haptic } from '../utils/haptics';

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

export interface GenreCount {
  name: string;
  count: number;
}

const GENRE_STYLE: Record<string, { icon: keyof typeof Ionicons.glyphMap; gradient: [string, string] }> = {
  Action: { icon: 'flash', gradient: ['#FF4D6D', '#B83280'] },
  Adventure: { icon: 'compass', gradient: ['#FFC24B', '#FF7A93'] },
  Comedy: { icon: 'happy', gradient: ['#FFB454', '#FF4D6D'] },
  Drama: { icon: 'rose', gradient: ['#8B7CFF', '#5CA8FF'] },
  Fantasy: { icon: 'sparkles', gradient: ['#8B7CFF', '#FF4D6D'] },
  Romance: { icon: 'heart', gradient: ['#FF7A93', '#8B7CFF'] },
  'Sci-Fi': { icon: 'planet', gradient: ['#5CA8FF', '#8B7CFF'] },
  'Slice of Life': { icon: 'cafe', gradient: ['#3DDC97', '#5CA8FF'] },
  Supernatural: { icon: 'moon', gradient: ['#63637A', '#8B7CFF'] },
  Mystery: { icon: 'eye', gradient: ['#8B7CFF', '#3DDC97'] },
  Sports: { icon: 'football', gradient: ['#3DDC97', '#FFC24B'] },
  Horror: { icon: 'skull', gradient: ['#FF5C5C', '#8B7CFF'] },
  Music: { icon: 'musical-notes', gradient: ['#FF7A93', '#FFC24B'] },
  'Avant Garde': { icon: 'shapes', gradient: ['#5CA8FF', '#FF4D6D'] },
};

const FALLBACK_STYLE = { icon: 'prism' as keyof typeof Ionicons.glyphMap, gradient: ['#8B7CFF', '#FF4D6D'] as [string, string] };

function GenreTile({ genre, width, index }: { genre: GenreCount; width: number; index: number }) {
  const { prefs } = usePrefs();
  const styles = useThemedStyles(makeStyles);
  const router = useRouter();
  const scale = useSharedValue(1);
  const animStyle = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));
  const style = GENRE_STYLE[genre.name] ?? FALLBACK_STYLE;
  const gradient: [string, string] = prefs.monochrome
    ? [desaturateHex(style.gradient[0]), desaturateHex(style.gradient[1])]
    : style.gradient;

  return (
    <Animated.View entering={prefs.reduceMotion ? undefined : FadeInDown.delay(index * 70).duration(520).springify().damping(18)}>
      <AnimatedPressable
        accessibilityRole="button"
        accessibilityLabel={`Browse ${genre.name}`}
        onPress={() => {
          haptic('select');
          router.push({ pathname: '/genre/[name]', params: { name: genre.name } });
        }}
        onPressIn={() => (scale.value = withSpring(0.95, { damping: 17, stiffness: 300 }))}
        onPressOut={() => (scale.value = withSpring(1, { damping: 17, stiffness: 300 }))}
        style={[{ width, height: 86 }, styles.tile, animStyle]}
      >
        <LinearGradient
          colors={gradient}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={StyleSheet.absoluteFill}
        />
        <LinearGradient
          colors={['rgba(7,7,12,0)', 'rgba(7,7,12,0.38)']}
          style={StyleSheet.absoluteFill}
          pointerEvents="none"
        />
        <Ionicons name={style.icon} size={52} color="rgba(255,255,255,0.2)" style={styles.tileIcon} />
        <View style={styles.tileText} pointerEvents="none">
          <Text style={styles.tileName} numberOfLines={1}>{genre.name}</Text>
          <Text style={styles.tileCount}>{genre.count} titles</Text>
        </View>
      </AnimatedPressable>
    </Animated.View>
  );
}

export function GenreMosaic({ genres }: { genres: GenreCount[] }) {
  const styles = useThemedStyles(makeStyles);
  const { width } = useWindowDimensions();
  const tileW = (Math.min(width, 560) - gutter * 2 - 12) / 2;
  if (!genres.length) return null;

  return (
    <View>
      <View style={styles.header}>
        <Text style={styles.title}>Browse by Genre</Text>
        <View style={styles.tag}>
          <Text style={styles.tagText}>Mosaic</Text>
        </View>
      </View>
      <View style={styles.grid}>
        {genres.slice(0, 6).map((g, i) => (
          <GenreTile key={g.name} genre={g} width={tileW} index={i} />
        ))}
      </View>
    </View>
  );
}

const makeStyles = (colors: Palette) => ({
  header: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 10,
    paddingHorizontal: gutter,
    marginBottom: 14,
  },
  title: {
    fontFamily: font.semi,
    fontSize: 16.5,
    color: colors.text,
    letterSpacing: 0.2,
  },
  tag: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
    backgroundColor: colors.violetSoft,
  },
  tagText: {
    fontFamily: font.semi,
    fontSize: 9.5,
    letterSpacing: 0.8,
    color: colors.violet,
    textTransform: 'uppercase' as const,
  },
  grid: {
    flexDirection: 'row' as const,
    flexWrap: 'wrap' as const,
    gap: 12,
    paddingHorizontal: gutter,
  },
  tile: {
    borderRadius: 16,
    overflow: 'hidden' as const,
    justifyContent: 'flex-end' as const,
  },
  tileIcon: {
    position: 'absolute' as const,
    right: 8,
    top: 10,
  },
  tileText: {
    padding: 12,
  },
  tileName: {
    fontFamily: font.displayBold,
    fontSize: 15,
    color: colors.white,
    letterSpacing: -0.2,
    textShadowColor: 'rgba(0,0,0,0.4)',
    textShadowRadius: 6,
    textShadowOffset: { width: 0, height: 1 },
  },
  tileCount: {
    marginTop: 2,
    fontFamily: font.medium,
    fontSize: 10,
    letterSpacing: 0.3,
    color: 'rgba(255,255,255,0.78)',
  },
});