import { useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState, type Ref } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Keyboard,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  useWindowDimensions,
  View,
  type ScrollViewInstance,
} from 'react-native';
import { useQuery } from '@tanstack/react-query';
import { Ionicons } from '@expo/vector-icons';
import { useRouter, useScrollToTop } from 'expo-router';
import { getSeason, searchAnime } from '../../api/anivault';
import {
  ANILIST_GENRES,
  DEFAULT_SEARCH_FILTERS,
  SEARCH_FORMATS,
  SEARCH_SEASONS,
  SEARCH_STATUSES,
  activeFilterCount,
  canSearch,
  toggleFacet,
  toggleGenre,
  type SearchFilters,
  type SearchFormat,
  type SearchSeason,
  type SearchStatus,
} from '../../api/searchQuery';
import type { Anime, SearchResult } from '../../api/types';
import { rememberAnime } from '../../store/detailCache';
import { font, gutter, type Palette } from '../../theme';
import { usePrefs, useThemedStyles } from '../../store/prefs';
import { ScreenHeader } from '../../components/ScreenHeader';
import { AnimeCard } from '../../components/AnimeCard';
import { MoonMark } from '../../components/MoonMark';
import { haptic } from '../../utils/haptics';

function normalize(r: SearchResult): Anime {
  return {
    malId: r.malId ?? r.id,
    anilistId: r.id,
    title: r.title,
    titleEnglish: r.titleEnglish,
    titleRomaji: r.titleRomaji,
    titleJapanese: r.titleNative,
    poster: r.coverImage,
    banner: null,
    score: null,
    genres: [],
    episodes: r.episodes,
    format: r.format,
    status: r.status,
    synopsis: null,
    season: r.season,
    seasonYear: r.seasonYear,
    startYear: r.startYear,
  };
}

const SORT_OPTIONS: { value: SearchFilters['sort']; label: string }[] = [
  { value: 'SEARCH_MATCH', label: 'Best match' },
  { value: 'POPULARITY_DESC', label: 'Popular' },
  { value: 'SCORE_DESC', label: 'Top rated' },
  { value: 'START_DATE_DESC', label: 'Newest' },
];

const FORMAT_OPTIONS = SEARCH_FORMATS.map((f) => ({
  value: f,
  label: f === 'TV' ? 'TV' : f.charAt(0) + f.slice(1).toLowerCase(),
}));
const STATUS_OPTIONS = SEARCH_STATUSES.map((s) => ({
  value: s,
  label: s === 'RELEASING' ? 'Airing' : s === 'FINISHED' ? 'Finished' : 'Upcoming',
}));
const SEASON_OPTIONS = SEARCH_SEASONS.map((s) => ({ value: s, label: s.charAt(0) + s.slice(1).toLowerCase() }));
const YEAR_OPTIONS = Array.from({ length: 12 }, (_, i) => {
  const year = new Date().getFullYear() - i;
  return { value: String(year), label: String(year) };
});
const GENRE_OPTIONS = ANILIST_GENRES.map((g) => ({ value: g, label: g }));

interface SearchFieldHandle {
  setText: (text: string) => void;
}

/**
 * Keystrokes stay inside this component; the screen only re-renders when the
 * debounced query settles, so typing never re-renders the results grid.
 */
function SearchField({
  colors,
  onSearch,
  ref,
}: {
  colors: Palette;
  onSearch: (query: string) => void;
  ref?: Ref<SearchFieldHandle>;
}) {
  const styles = useThemedStyles(makeStyles);
  const [text, setText] = useState('');
  const searchRef = useRef(onSearch);
  useEffect(() => {
    searchRef.current = onSearch;
  }, [onSearch]);
  useEffect(() => {
    const timer = setTimeout(() => searchRef.current(text.trim()), 220);
    return () => clearTimeout(timer);
  }, [text]);
  useImperativeHandle(ref, () => ({ setText }), []);

  return (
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
        enterKeyHint="search"
        selectionColor={colors.accent}
        accessibilityLabel="Search anime titles"
        onSubmitEditing={() => {
          searchRef.current(text.trim());
          Keyboard.dismiss();
        }}
      />
      {!!text && (
        <Pressable onPress={() => setText('')} accessibilityLabel="Clear search" hitSlop={10}>
          <Ionicons name="close-circle" size={18} color={colors.textFaint} />
        </Pressable>
      )}
    </View>
  );
}

function ChipRow({
  label,
  hint,
  options,
  isSelected,
  onPress,
}: {
  label: string;
  hint?: string;
  options: { value: string; label: string }[];
  isSelected: (value: string) => boolean;
  onPress: (value: string) => void;
}) {
  const styles = useThemedStyles(makeStyles);
  return (
    <View style={styles.facet}>
      <Text style={styles.facetLabel}>{label}</Text>
      {!!hint && <Text style={styles.facetHint}>{hint}</Text>}
      <View style={styles.facetChips}>
        {options.map((option) => {
          const selected = isSelected(option.value);
          return (
            <Pressable
              key={option.value}
              accessibilityRole="button"
              accessibilityState={{ selected }}
              accessibilityLabel={`${label}: ${option.label}`}
              hitSlop={8}
              onPress={() => {
                haptic('select');
                onPress(option.value);
              }}
              style={({ pressed }) => [styles.chip, selected && styles.chipActive, pressed && { opacity: 0.7 }]}
            >
              <Text style={[styles.chipText, selected && styles.chipTextActive]}>{option.label}</Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

export default function SearchScreen() {
  const { colors } = usePrefs();
  const styles = useThemedStyles(makeStyles);
  const { width } = useWindowDimensions();
  const router = useRouter();
  const contentW = Math.min(width, 560);
  const cardW = (contentW - gutter * 2 - 24) / 3;
  const [queryText, setQueryText] = useState('');
  const fieldRef = useRef<SearchFieldHandle>(null);
  const idleRef = useRef<ScrollViewInstance>(null);
  const gridRef = useRef<FlatList<Anime>>(null);
  useScrollToTop(idleRef);
  useScrollToTop(gridRef);
  const [filters, setFilters] = useState<SearchFilters>(DEFAULT_SEARCH_FILTERS);
  const [showFilters, setShowFilters] = useState(false);
  const activeCount = activeFilterCount(filters);
  // Text needs two characters, but a filter-only browse is valid on its own.
  const effective = useMemo<SearchFilters>(() => ({ ...filters, query: queryText }), [filters, queryText]);
  const searchable = canSearch(effective);
  const openDetail = useCallback((a: Anime) => {
    rememberAnime(a);
    router.push({ pathname: '/anime/[id]', params: { id: String(a.malId) } });
  }, [router]);

  const query = useQuery({
    queryKey: ['search', effective],
    queryFn: () => searchAnime(effective.query, effective),
    enabled: searchable,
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
      <SearchField ref={fieldRef} colors={colors} onSearch={setQueryText} />

      <View style={styles.filterBar}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.sortRow}>
          {SORT_OPTIONS.map((option) => {
            const selected = filters.sort === option.value;
            return (
              <Pressable
                key={option.value}
                accessibilityRole="button"
                accessibilityState={{ selected }}
                accessibilityLabel={`Sort by ${option.label}`}
                hitSlop={8}
                onPress={() => {
                  haptic('select');
                  setFilters((f) => ({ ...f, sort: option.value }));
                }}
                style={({ pressed }) => [
                  styles.sortChip,
                  selected && styles.sortChipActive,
                  pressed && { opacity: 0.7 },
                ]}
              >
                <Text style={[styles.sortText, selected && styles.sortTextActive]}>{option.label}</Text>
              </Pressable>
            );
          })}
        </ScrollView>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={activeCount > 0 ? `Filters, ${activeCount} applied` : 'Filters'}
          accessibilityState={{ expanded: showFilters }}
          hitSlop={8}
          onPress={() => {
            haptic('light');
            setShowFilters((v) => !v);
          }}
          style={({ pressed }) => [
            styles.filterToggle,
            activeCount > 0 && styles.filterToggleActive,
            pressed && { opacity: 0.75 },
          ]}
        >
          <Ionicons name="options-outline" size={15} color={activeCount > 0 ? colors.accentHi : colors.textDim} />
          <Text style={[styles.filterToggleText, activeCount > 0 && { color: colors.accentHi }]}>
            {activeCount > 0 ? `Filters · ${activeCount}` : 'Filters'}
          </Text>
        </Pressable>
      </View>

      {showFilters && (
        <ScrollView style={styles.panel} showsVerticalScrollIndicator={false} contentContainerStyle={styles.panelBody}>
          <ChipRow
            label="Type"
            options={FORMAT_OPTIONS}
            isSelected={(v) => filters.format === v}
            onPress={(v) => setFilters((f) => ({ ...f, format: toggleFacet(f.format, v as SearchFormat) }))}
          />
          <ChipRow
            label="Status"
            options={STATUS_OPTIONS}
            isSelected={(v) => filters.status === v}
            onPress={(v) => setFilters((f) => ({ ...f, status: toggleFacet(f.status, v as SearchStatus) }))}
          />
          <ChipRow
            label="Year"
            options={YEAR_OPTIONS}
            isSelected={(v) => String(filters.year) === v}
            onPress={(v) =>
              setFilters((f) => {
                const year = Number(v);
                const next = f.year === year ? null : year;
                // A season without a year is rejected by AniList, so drop it.
                return { ...f, year: next, season: next == null ? null : f.season };
              })
            }
          />
          <ChipRow
            label="Season"
            hint={filters.year == null ? 'Pick a year first' : undefined}
            options={SEASON_OPTIONS}
            isSelected={(v) => filters.season === v}
            onPress={(v) => setFilters((f) => ({ ...f, season: toggleFacet(f.season, v as SearchSeason) }))}
          />
          <ChipRow
            label="Genres"
            options={GENRE_OPTIONS}
            isSelected={(v) => filters.genres.includes(v)}
            onPress={(v) => setFilters((f) => toggleGenre(f, v))}
          />
          {activeCount > 0 && (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Clear all filters"
              hitSlop={8}
              onPress={() => {
                haptic('light');
                setFilters((f) => ({ ...DEFAULT_SEARCH_FILTERS, query: f.query }));
              }}
              style={({ pressed }) => [styles.resetBtn, pressed && { opacity: 0.75 }]}
            >
              <Ionicons name="refresh" size={13} color={colors.textDim} />
              <Text style={styles.resetText}>Clear filters</Text>
            </Pressable>
          )}
        </ScrollView>
      )}

      {!searchable ? (
        <ScrollView
          ref={idleRef}
          showsVerticalScrollIndicator={false}
          keyboardDismissMode="on-drag"
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={styles.idle}
        >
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
                    hitSlop={6}
                    style={({ pressed }) => [styles.pill, pressed && { opacity: 0.7 }]}
                    onPress={() => fieldRef.current?.setText(t)}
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
                    hitSlop={6}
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
          <Text style={styles.centerBody}>
            Nothing found for {effective.query ? `“${effective.query}”` : 'these filters'}. Try a different search.
          </Text>
        </View>
      ) : (
        <FlatList
          ref={gridRef}
          data={results}
          numColumns={3}
          keyboardDismissMode="on-drag"
          keyboardShouldPersistTaps="handled"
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
  filterBar: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 8,
    marginBottom: 14,
  },
  sortRow: {
    gap: 7,
    paddingHorizontal: gutter,
    paddingRight: 12,
  },
  sortChip: {
    height: 30,
    paddingHorizontal: 13,
    borderRadius: 999,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.hairline,
  },
  sortChipActive: {
    backgroundColor: colors.accentSoft,
    borderColor: colors.accentBorder,
  },
  sortText: {
    fontFamily: font.semi,
    fontSize: 11.5,
    color: colors.textDim,
  },
  sortTextActive: {
    color: colors.accentHi,
  },
  filterToggle: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 6,
    height: 30,
    paddingHorizontal: 12,
    marginRight: gutter,
    borderRadius: 999,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.hairline,
  },
  filterToggleActive: {
    backgroundColor: colors.accentSoft,
    borderColor: colors.accentBorder,
  },
  filterToggleText: {
    fontFamily: font.semi,
    fontSize: 11.5,
    color: colors.textDim,
  },
  panel: {
    maxHeight: 336,
    marginHorizontal: gutter,
    marginBottom: 14,
    borderRadius: 15,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.hairline,
  },
  panelBody: {
    padding: 14,
    gap: 14,
  },
  facet: {
    gap: 7,
  },
  facetLabel: {
    fontFamily: font.semi,
    fontSize: 11.5,
    color: colors.textFaint,
    textTransform: 'uppercase' as const,
    letterSpacing: 0.7,
  },
  facetHint: {
    fontFamily: font.regular,
    fontSize: 10.5,
    color: colors.textFaint,
    marginTop: -3,
  },
  facetChips: {
    flexDirection: 'row' as const,
    flexWrap: 'wrap' as const,
    gap: 7,
  },
  chip: {
    height: 28,
    paddingHorizontal: 11,
    borderRadius: 999,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    backgroundColor: colors.surfaceHi,
    borderWidth: 1,
    borderColor: colors.hairline,
  },
  chipActive: {
    backgroundColor: colors.accentSoft,
    borderColor: colors.accentBorder,
  },
  chipText: {
    fontFamily: font.semi,
    fontSize: 11,
    color: colors.textDim,
  },
  chipTextActive: {
    color: colors.accentHi,
  },
  resetBtn: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 6,
    alignSelf: 'flex-start' as const,
    paddingVertical: 6,
  },
  resetText: {
    fontFamily: font.semi,
    fontSize: 11.5,
    color: colors.textDim,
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