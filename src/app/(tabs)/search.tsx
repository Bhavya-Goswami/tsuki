import { useDeferredValue, useCallback, useMemo, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, ScrollView, Text, TextInput, useWindowDimensions, View } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { getSeason, searchAnime } from '../../api/anivault';
import type { Anime, SearchResult } from '../../api/types';
import { rememberAnime } from '../../store/detailCache';
import { font, gutter, type Palette } from '../../theme';
import { usePrefs, useThemedStyles } from '../../store/prefs';
import { ScreenHeader } from '../../components/ScreenHeader';
import { AnimeCard } from '../../components/AnimeCard';
import { MoonMark } from '../../components/MoonMark';

function normalize(r: SearchResult): Anime {
  return {
    malId: r.malId ?? r.id,
    anilistId: r.id,
    title: r.title,
    poster: r.coverImage,
    banner: null,
    score: null,
    genres: [],
    episodes: r.episodes,
    format: r.format,
    status: r.status,
    synopsis: null,
  };
}

export default function SearchScreen() {
  const { colors } = usePrefs();
  const styles = useThemedStyles(makeStyles);
  const { width } = useWindowDimensions();
  const router = useRouter();
  const contentW = Math.min(width, 560);
  const cardW = (contentW - gutter * 2 - 24) / 3;
  const [text, setText] = useState('');
  const deferred = useDeferredValue(text.trim());
  const q = deferred.length >= 2 ? deferred : '';
  const openDetail = useCallback((a: Anime) => {
    rememberAnime(a);
    router.push({ pathname: '/anime/[id]', params: { id: String(a.malId) } });
  }, [router]);

  const query = useQuery({
    queryKey: ['search', q],
    queryFn: () => searchAnime(q),
    enabled: q.length >= 2,
    staleTime: 5 * 60 * 1000,
  });

  const seasonQuery = useQuery({
    queryKey: ['season'],
    queryFn: getSeason,
    staleTime: 10 * 60 * 1000,
  });

  const trending = useMemo(
    () =>
      (seasonQuery.data?.media ?? [])
        .map((m) => m.title.english || m.title.romaji)
        .filter((t): t is string => !!t)
        .slice(0, 10),
    [seasonQuery.data]
  );

  const genres = useMemo(() => {
    const counts = new Map<string, number>();
    for (const m of seasonQuery.data?.media ?? []) {
      for (const g of m.genres ?? []) counts.set(g, (counts.get(g) ?? 0) + 1);
    }
    return [...counts.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 8)
      .map(([name]) => name);
  }, [seasonQuery.data]);

  const results = useMemo(() => (query.data?.results ?? []).map(normalize), [query.data]);

  return (
    <View style={styles.root}>
      <ScreenHeader title="Search" />
      <View style={styles.inputWrap}>
        <Ionicons name="search" size={17} color={colors.textFaint} />
        <TextInput
          value={text}
          onChangeText={setText}
          placeholder="Titles, e.g. Frieren"
          placeholderTextColor={colors.textFaint}
          style={styles.input}
          autoCorrect={false}
          autoCapitalize="none"
          returnKeyType="search"
          selectionColor={colors.accent}
          accessibilityLabel="Search anime titles"
        />
        {!!text && (
          <Pressable onPress={() => setText('')} accessibilityLabel="Clear search" hitSlop={8}>
            <Ionicons name="close-circle" size={18} color={colors.textFaint} />
          </Pressable>
        )}
      </View>

      {q.length < 2 ? (
        <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.idle}>
          <View style={styles.idleHero}>
            <MoonMark size={34} dim />
            <Text style={styles.centerTitle}>Find your next watch</Text>
            <Text style={styles.centerBody}>
              Search thousands of titles, sourced from AniList and MyAnimeList.
            </Text>
          </View>
          {!!trending.length && (
            <View style={styles.section}>
              <Text style={styles.sectionLabel}>Trending this season</Text>
              <View style={styles.pills}>
                {trending.map((t) => (
                  <Pressable
                    key={t}
                    accessibilityRole="button"
                    accessibilityLabel={`Search for ${t}`}
                    style={({ pressed }) => [styles.pill, pressed && { opacity: 0.7 }]}
                    onPress={() => setText(t)}
                  >
                    <Ionicons name="trending-up" size={12} color={colors.accentHi} />
                    <Text style={styles.pillText} numberOfLines={1}>{t}</Text>
                  </Pressable>
                ))}
              </View>
            </View>
          )}
          {!!genres.length && (
            <View style={styles.section}>
              <Text style={styles.sectionLabel}>Browse by genre</Text>
              <View style={styles.pills}>
                {genres.map((g) => (
                  <Pressable
                    key={g}
                    accessibilityRole="button"
                    accessibilityLabel={`Browse ${g}`}
                    style={({ pressed }) => [styles.genrePill, pressed && { opacity: 0.7 }]}
                    onPress={() => router.push({ pathname: '/genre/[name]', params: { name: g } })}
                  >
                    <Text style={styles.genrePillText}>{g}</Text>
                    <Ionicons name="chevron-forward" size={10} color={colors.violet} />
                  </Pressable>
                ))}
              </View>
            </View>
          )}
        </ScrollView>
      ) : query.isPending ? (
        <View style={styles.center}>
          <ActivityIndicator color={colors.accent} />
        </View>
      ) : query.isError ? (
        <View style={styles.center}>
          <Text style={styles.centerTitle}>Search failed</Text>
          <Text style={styles.centerBody}>Check your connection to the API and try again.</Text>
          <Pressable style={styles.retry} onPress={() => query.refetch()}>
            <Text style={styles.retryText}>Retry</Text>
          </Pressable>
        </View>
      ) : results.length === 0 ? (
        <View style={styles.center}>
          <MoonMark size={38} dim />
          <Text style={styles.centerTitle}>No matches</Text>
          <Text style={styles.centerBody}>Nothing found for “{q}”. Try a different title.</Text>
        </View>
      ) : (
        <FlatList
          data={results}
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
  inputWrap: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 10,
    marginHorizontal: gutter,
    marginBottom: 18,
    paddingHorizontal: 15,
    height: 48,
    borderRadius: 15,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.hairline,
  },
  input: {
    flex: 1,
    fontFamily: font.regular,
    fontSize: 14,
    color: colors.text,
    paddingVertical: 0,
    // RN's TextStyle type lacks 'none'; web needs it to kill the focus outline.
    outlineStyle: 'none' as 'solid',
  },
  center: {
    flex: 1,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    paddingHorizontal: 44,
    gap: 11,
    paddingBottom: 90,
  },
  centerTitle: {
    marginTop: 6,
    fontFamily: font.displayBold,
    fontSize: 18,
    color: colors.text,
    letterSpacing: -0.2,
  },
  centerBody: {
    fontFamily: font.regular,
    fontSize: 12.5,
    lineHeight: 18.5,
    color: colors.textDim,
    textAlign: 'center' as const,
  },
  retry: {
    marginTop: 6,
    paddingHorizontal: 22,
    height: 40,
    borderRadius: 999,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    backgroundColor: colors.accent,
  },
  retryText: {
    fontFamily: font.semi,
    fontSize: 13,
    color: colors.onAccent,
  },
  grid: {
    paddingHorizontal: gutter,
    gap: 16,
    paddingBottom: 130,
  },
  idle: {
    paddingHorizontal: gutter,
    paddingBottom: 130,
    gap: 26,
  },
  idleHero: {
    alignItems: 'center' as const,
    gap: 9,
    paddingTop: 18,
  },
  section: {
    gap: 12,
  },
  sectionLabel: {
    fontFamily: font.semi,
    fontSize: 10.5,
    letterSpacing: 1.6,
    textTransform: 'uppercase' as const,
    color: colors.textFaint,
  },
  pills: {
    flexDirection: 'row' as const,
    flexWrap: 'wrap' as const,
    gap: 8,
  },
  pill: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 6,
    maxWidth: '100%',
    paddingHorizontal: 13,
    paddingVertical: 8,
    borderRadius: 999,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.hairline,
  },
  pillText: {
    fontFamily: font.medium,
    fontSize: 12,
    color: colors.textDim,
    flexShrink: 1,
  },
  genrePill: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 4,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
    backgroundColor: colors.violetSoft,
  },
  genrePillText: {
    fontFamily: font.medium,
    fontSize: 11.5,
    color: colors.violet,
  },
});