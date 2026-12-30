import { Fragment, useCallback, useRef, type ComponentRef } from 'react';
import { RefreshControl, Text, View } from 'react-native';
import Animated, { FadeIn, useAnimatedScrollHandler, useSharedValue } from 'react-native-reanimated';
import { useRouter, useScrollToTop } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { Anime } from '../../api/types';
import { useHomeFeed } from '../../hooks/useHomeFeed';
import { rememberAnime } from '../../store/detailCache';
import { font, type Palette } from '../../theme';
import { usePrefs, useThemedStyles } from '../../store/prefs';
import { seasonLabel } from '../../utils/text';
import { TopBar } from '../../components/TopBar';
import { HeroCarousel } from '../../components/HeroCarousel';
import { MediaRow } from '../../components/MediaRow';
import { ContinueRow } from '../../components/ContinueRow';
import { SeasonStrip } from '../../components/SeasonStrip';
import { GenreMosaic } from '../../components/GenreMosaic';
import { HomeSkeleton } from '../../components/Skeleton';
import { ErrorState } from '../../components/ErrorState';
import { MoonMark } from '../../components/MoonMark';

export default function HomeScreen() {
  const { feed, isLoading, isError, isRefetching, refetch } = useHomeFeed();
  const { colors, prefs } = usePrefs();
  const styles = useThemedStyles(makeStyles);
  const insets = useSafeAreaInsets();
  const scrollY = useSharedValue(0);
  const onScroll = useAnimatedScrollHandler((e) => {
    scrollY.value = e.contentOffset.y;
  });
  const router = useRouter();
  const scrollRef = useRef<ComponentRef<typeof Animated.ScrollView>>(null);
  useScrollToTop(scrollRef);
  const openDetail = useCallback((a: Anime) => {
    rememberAnime(a);
    router.push({ pathname: '/anime/[id]', params: { id: String(a.malId) } });
  }, [router]);
  const playHero = useCallback((a: Anime) => {
    rememberAnime(a);
    router.push({ pathname: '/watch/[malId]/[ep]', params: { malId: String(a.malId), ep: '1' } });
  }, [router]);

  const rowEnabled = (key: string): boolean => {
    switch (key) {
      case 'top10': return prefs.home.top10;
      case 'lineup': return prefs.home.lineup;
      case 'acclaimed': return prefs.home.acclaimed;
      case 'classics': return prefs.home.classics;
      default: return key.startsWith('genre-') ? prefs.home.genreRows : true;
    }
  };
  const visibleRows = (feed?.rows ?? []).filter((row) => rowEnabled(row.key));

  return (
    <View style={styles.root}>
      {isLoading ? (
        <HomeSkeleton />
      ) : isError || !feed ? (
        <ErrorState onRetry={refetch} />
      ) : (
        <Animated.ScrollView
          ref={scrollRef}
          onScroll={onScroll}
          scrollEventThrottle={16}
          showsVerticalScrollIndicator={false}
          contentInsetAdjustmentBehavior="never"
          refreshControl={
            <RefreshControl
              refreshing={isRefetching}
              onRefresh={refetch}
              tintColor={colors.accent}
              colors={[colors.accent]}
              progressBackgroundColor={colors.surface}
            />
          }
          contentContainerStyle={[
            styles.scrollContent,
            !prefs.home.hero && { paddingTop: insets.top + 70 },
          ]}
        >
          {prefs.home.hero && (
            <Animated.View entering={prefs.reduceMotion ? undefined : FadeIn.duration(650)}>
              <HeroCarousel items={feed.hero} scrollY={scrollY} onSelect={openDetail} onPlay={playHero} />
            </Animated.View>
          )}
          {prefs.home.stats && (
            <View style={styles.strip}>
              <SeasonStrip
                season={seasonLabel(feed.season, feed.seasonYear)}
                total={feed.stats.total}
                airing={feed.stats.airing}
                avgScore={feed.stats.avgScore}
              />
            </View>
          )}
          <View style={styles.rows}>
            {prefs.home.continue && <ContinueRow />}
            {visibleRows.map((row, i) => (
              <Fragment key={row.key}>
                <MediaRow row={row} index={i} onPressItem={openDetail} />
                {i === 2 && prefs.home.mosaic && <GenreMosaic genres={feed.genres} />}
              </Fragment>
            ))}
            <View style={styles.footer}>
              <MoonMark size={18} dim />
              <Text style={styles.footerBrand}>TSUKI</Text>
              <Text style={styles.footerSub}>AniList · MyAnimeList · on-device</Text>
            </View>
          </View>
        </Animated.ScrollView>
      )}
      <TopBar scrollY={scrollY} />
    </View>
  );
}

const makeStyles = (colors: Palette) => ({
  root: {
    flex: 1,
    backgroundColor: colors.bg,
  },
  scrollContent: {
    paddingBottom: 130,
  },
  strip: {
    marginTop: 22,
  },
  rows: {
    marginTop: 28,
    gap: 32,
  },
  footer: {
    alignItems: 'center' as const,
    gap: 7,
    marginTop: 14,
  },
  footerBrand: {
    fontFamily: font.displayBold,
    fontSize: 12,
    letterSpacing: 4,
    color: colors.textFaint,
  },
  footerSub: {
    fontFamily: font.regular,
    fontSize: 10.5,
    color: colors.textFaint,
    opacity: 0.7,
  },
});