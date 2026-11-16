import { useCallback, useMemo } from 'react';
import { FlatList, Text, useWindowDimensions, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { getSeason } from '../../api/anivault';
import type { Anime } from '../../api/types';
import { normalizeSeason } from '../../hooks/useHomeFeed';
import { rememberAnime } from '../../store/detailCache';
import { font, gutter, type Palette } from '../../theme';
import { useThemedStyles } from '../../store/prefs';
import { AnimeCard } from '../../components/AnimeCard';
import { GlassButton } from '../../components/GlassButton';
import { MoonMark } from '../../components/MoonMark';

export default function GenreScreen() {
  const { name } = useLocalSearchParams<{ name: string }>();
  const genre = typeof name === 'string' ? name : '';
  const styles = useThemedStyles(makeStyles);
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const cardW = (Math.min(width, 560) - gutter * 2 - 24) / 3;
  const openDetail = useCallback((a: Anime) => {
    rememberAnime(a);
    router.push({ pathname: '/anime/[id]', params: { id: String(a.malId) } });
  }, [router]);

  const seasonQuery = useQuery({
    queryKey: ['season'],
    queryFn: getSeason,
    staleTime: 10 * 60 * 1000,
  });

  const items = useMemo(() => {
    const data = seasonQuery.data;
    if (!data) return [];
    return data.media
      .filter((m) => m.genres?.includes(genre))
      .map((m) => normalizeSeason(m, data.seasonYear))
      .filter((a): a is Anime => a !== null);
  }, [seasonQuery.data, genre]);

  return (
    <View style={[styles.root, { paddingTop: insets.top + 8 }]}>
      <View style={styles.header}>
        <GlassButton icon="chevron-back" label="Go back" size={38} onPress={() => router.back()} />
        <View style={styles.headerText}>
          <Text style={styles.title} numberOfLines={1}>{genre}</Text>
          <Text style={styles.subtitle}>
            {items.length} {items.length === 1 ? 'title' : 'titles'} this season
          </Text>
        </View>
      </View>
      {seasonQuery.isPending ? (
        <View style={styles.center}>
          <MoonMark size={36} dim />
        </View>
      ) : items.length === 0 ? (
        <View style={styles.center}>
          <MoonMark size={36} dim />
          <Text style={styles.centerTitle}>Nothing here yet</Text>
          <Text style={styles.centerBody}>No {genre} titles in the current season.</Text>
        </View>
      ) : (
        <FlatList
          data={items}
          numColumns={3}
          keyExtractor={(item) => String(item.malId)}
          showsVerticalScrollIndicator={false}
          contentContainerStyle={styles.grid}
          columnWrapperStyle={{ gap: 12 }}
          renderItem={({ item }) => <AnimeCard item={item} width={cardW} onPress={openDetail} />}
        />
      )}
    </View>
  );
}

const makeStyles = (colors: Palette) => ({
  root: {
    flex: 1,
    backgroundColor: colors.bg,
  },
  header: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 14,
    paddingHorizontal: gutter,
    paddingBottom: 16,
  },
  headerText: {
    flex: 1,
  },
  title: {
    fontFamily: font.displayBold,
    fontSize: 24,
    color: colors.text,
    letterSpacing: -0.4,
  },
  subtitle: {
    marginTop: 2,
    fontFamily: font.regular,
    fontSize: 12,
    color: colors.textDim,
  },
  center: {
    flex: 1,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    gap: 10,
    paddingHorizontal: 44,
    paddingBottom: 80,
  },
  centerTitle: {
    marginTop: 6,
    fontFamily: font.displayBold,
    fontSize: 18,
    color: colors.text,
  },
  centerBody: {
    fontFamily: font.regular,
    fontSize: 12.5,
    color: colors.textDim,
    textAlign: 'center' as const,
  },
  grid: {
    paddingHorizontal: gutter,
    gap: 16,
    paddingBottom: 48,
  },
});