import { useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { formatDuration, computeWatchStats } from '../stats/watchStats';
import { allAnimeMeta, loadAnimeMeta, rememberAnimeMeta } from '../store/animeMeta';
import { useMyList } from '../store/mylist';
import { usePositions } from '../store/positions';
import { usePrefs, useThemedStyles } from '../store/prefs';
import { useWatched } from '../store/watched';
import { font, gutter, type Palette } from '../theme';
import { GlassButton } from '../components/GlassButton';
import { ScreenHeader } from '../components/ScreenHeader';

export default function StatsScreen() {
  const router = useRouter();
  const { colors } = usePrefs();
  const styles = useThemedStyles(makeStyles);
  const watched = useWatched();
  const positions = usePositions();
  const myList = useMyList();
  const insets = useSafeAreaInsets();
  const [metaLoaded, setMetaLoaded] = useState(false);

  useEffect(() => {
    loadAnimeMeta()
      .then(() => setMetaLoaded(true))
      .catch(() => setMetaLoaded(true));
  }, []);

  // Titles saved to My List carry their own genres, so fold them into the cache.
  useEffect(() => {
    for (const anime of myList.items) rememberAnimeMeta(anime);
  }, [myList.items]);

  const stats = useMemo(
    () => computeWatchStats({ watched: watched.map, positions, meta: allAnimeMeta() }),
    // metaLoaded is what makes the metadata map change under us; it is not read directly.
    [watched.map, positions, metaLoaded, myList.items] // eslint-disable-line react-hooks/exhaustive-deps
  );

  const tiles = [
    { label: 'Episodes', value: String(stats.episodes) },
    { label: 'Watch time', value: formatDuration(stats.minutes) },
    { label: 'Series', value: String(stats.series) },
    { label: 'Completed', value: String(stats.completedSeries) },
  ];

  return (
    <ScrollView
      style={styles.root}
      contentContainerStyle={{ paddingBottom: insets.bottom + 40 }}
      showsVerticalScrollIndicator={false}
    >
      <ScreenHeader
        title="Statistics"
        right={<GlassButton icon="chevron-back" label="Go back" onPress={() => router.back()} />}
      />

      <View style={styles.tileGrid}>
        {tiles.map((tile) => (
          <View key={tile.label} style={styles.tile}>
            <Text style={styles.tileValue}>{tile.value}</Text>
            <Text style={styles.tileLabel}>{tile.label}</Text>
          </View>
        ))}
      </View>

      {stats.episodes === 0 ? (
        <View style={styles.empty}>
          <Text style={styles.emptyTitle}>Nothing tracked yet</Text>
          <Text style={styles.emptyBody}>
            Watch a few episodes and this fills in. Everything here is counted on this device only.
          </Text>
        </View>
      ) : (
        <>
          <Text style={styles.sectionLabel}>Most watched</Text>
          <View style={styles.panel}>
            {stats.topSeries.map((item, index) => (
              <Pressable
                key={item.malId}
                accessibilityRole="button"
                accessibilityLabel={`${item.title}, ${item.episodes} episodes watched`}
                onPress={() => router.push({ pathname: '/anime/[id]', params: { id: String(item.malId) } })}
                style={({ pressed }) => [
                  styles.seriesRow,
                  index < stats.topSeries.length - 1 && styles.divider,
                  pressed && { opacity: 0.7 },
                ]}
              >
                <Text style={styles.rank}>{index + 1}</Text>
                <Text style={styles.seriesTitle} numberOfLines={1}>
                  {item.title}
                </Text>
                <Text style={styles.seriesCount}>{item.episodes} ep</Text>
              </Pressable>
            ))}
          </View>

          {stats.genres.length > 0 && (
            <>
              <Text style={styles.sectionLabel}>By genre</Text>
              <View style={styles.panel}>
                {stats.genres.slice(0, 8).map((slice, index, all) => (
                  <View key={slice.genre} style={[styles.genreRow, index < all.length - 1 && styles.divider]}>
                    <View style={styles.genreHead}>
                      <Text style={styles.genreName}>{slice.genre}</Text>
                      <Text style={styles.genreCount}>{slice.episodes} ep</Text>
                    </View>
                    <View style={styles.barTrack}>
                      <View
                        style={[
                          styles.barFill,
                          { width: `${Math.max(3, Math.round(slice.share * 100))}%`, backgroundColor: colors.accent },
                        ]}
                      />
                    </View>
                  </View>
                ))}
              </View>
            </>
          )}

          <Text style={styles.footnote}>
            Watch time is estimated from the episodes you have marked and the lengths already seen. Genre totals only
            include titles Tsuki has cached metadata for.
          </Text>
        </>
      )}
    </ScrollView>
  );
}

const makeStyles = (colors: Palette) => ({
  root: {
    flex: 1,
    backgroundColor: colors.bg,
  },
  tileGrid: {
    flexDirection: 'row' as const,
    flexWrap: 'wrap' as const,
    gap: 10,
    paddingHorizontal: gutter,
    paddingBottom: 18,
  },
  tile: {
    flexGrow: 1,
    flexBasis: '45%' as const,
    paddingVertical: 14,
    paddingHorizontal: 14,
    borderRadius: 14,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.hairline,
    gap: 3,
  },
  tileValue: {
    fontFamily: font.displayBold,
    fontSize: 22,
    color: colors.text,
    letterSpacing: -0.4,
  },
  tileLabel: {
    fontFamily: font.medium,
    fontSize: 11,
    color: colors.textDim,
  },
  sectionLabel: {
    fontFamily: font.semi,
    fontSize: 12,
    color: colors.textFaint,
    textTransform: 'uppercase' as const,
    letterSpacing: 0.8,
    paddingHorizontal: gutter,
    paddingBottom: 8,
  },
  panel: {
    marginHorizontal: gutter,
    marginBottom: 20,
    borderRadius: 14,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.hairline,
    overflow: 'hidden' as const,
  },
  seriesRow: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 12,
    paddingVertical: 12,
    paddingHorizontal: 14,
  },
  divider: {
    borderBottomWidth: 1,
    borderBottomColor: colors.hairline,
  },
  rank: {
    fontFamily: font.displayBold,
    fontSize: 13,
    color: colors.textFaint,
    width: 16,
  },
  seriesTitle: {
    flex: 1,
    fontFamily: font.semi,
    fontSize: 13.5,
    color: colors.text,
  },
  seriesCount: {
    fontFamily: font.medium,
    fontSize: 11.5,
    color: colors.textDim,
  },
  genreRow: {
    paddingVertical: 11,
    paddingHorizontal: 14,
    gap: 7,
  },
  genreHead: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    justifyContent: 'space-between' as const,
  },
  genreName: {
    fontFamily: font.semi,
    fontSize: 13,
    color: colors.text,
  },
  genreCount: {
    fontFamily: font.medium,
    fontSize: 11,
    color: colors.textDim,
  },
  barTrack: {
    height: 6,
    borderRadius: 999,
    backgroundColor: colors.surfaceHi,
    overflow: 'hidden' as const,
  },
  barFill: {
    height: 6,
    borderRadius: 999,
  },
  empty: {
    paddingHorizontal: gutter,
    paddingTop: 24,
    gap: 8,
  },
  emptyTitle: {
    fontFamily: font.displayBold,
    fontSize: 18,
    color: colors.text,
  },
  emptyBody: {
    fontFamily: font.regular,
    fontSize: 13,
    lineHeight: 19,
    color: colors.textDim,
  },
  footnote: {
    fontFamily: font.regular,
    fontSize: 11,
    lineHeight: 16,
    color: colors.textFaint,
    paddingHorizontal: gutter,
  },
});
