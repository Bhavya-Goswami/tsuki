import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Platform, Pressable, ScrollView, Share, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import Animated, {
  Easing,
  Extrapolation,
  FadeIn,
  FadeInDown,
  FadeInUp,
  interpolate,
  useAnimatedProps,
  useAnimatedScrollHandler,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { BlurView } from 'expo-blur';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { getSeason } from '../../api/anivault';
import type { Anime, Recommendation, SeriesEntry } from '../../api/types';
import { useMyList } from '../../store/mylist';
import { rememberAnime } from '../../store/detailCache';
import { rememberAnimeMeta } from '../../store/animeMeta';
import { useAnimeDetail } from '../../hooks/useAnimeDetail';
import { useAnimeExtras } from '../../hooks/useAnimeExtras';
import { useFranchise } from '../../hooks/useFranchise';
import { normalizeSeason } from '../../hooks/useHomeFeed';
import { font, gutter, type Palette } from '../../theme';
import { usePrefs, useThemedStyles } from '../../store/prefs';
import { formatFormat, formatScore, seasonLabel } from '../../utils/text';
import { GlassButton } from '../../components/GlassButton';
import { MoonMark } from '../../components/MoonMark';
import { ScoreRing } from '../../components/ScoreRing';
import { StatusChip } from '../../components/StatusChip';
import { AnimeCard } from '../../components/AnimeCard';
import { SeasonTimeline } from '../../components/SeasonTimeline';
import { Shimmer, ShimmerGrid } from '../../components/Skeleton';
import { ErrorState } from '../../components/ErrorState';
import { EpisodeSelector } from '../../components/EpisodeSelector';
import { BulkDownloadSheet } from '../../components/BulkDownloadSheet';
import { useEpisodeActions } from '../../hooks/useEpisodeActions';
import { useContinueEpisode } from '../../store/positions';
import {
  CharactersRow,
  CharactersSkeleton,
  DetailsGrid,
  DetailsSkeleton,
  LinksRow,
  LinksSkeleton,
  RecommendationsRow,
  RecsSkeleton,
  ThemesList,
  ThemesSkeleton,
} from '../../components/DetailExtras';

const AnimatedBlur = Animated.createAnimatedComponent(BlurView);
const SYNOPSIS_COLLAPSED = 92;

export default function AnimeDetailScreen() {
  const params = useLocalSearchParams<{ id: string }>();
  const malId = Number(Array.isArray(params.id) ? params.id[0] : params.id);
  const { colors, prefs } = usePrefs();
  const styles = useThemedStyles(makeStyles);
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { width: winW, height: winH } = useWindowDimensions();
  const width = Math.min(winW, 560);
  const heroH = Math.min(Math.max(width * 0.66, 250), Math.min(380, winH * 0.44));

  const { anime, info, infoPending, isLoading, isError, refetch } = useAnimeDetail(malId);
  const franchise = useFranchise(malId);
  const extras = useAnimeExtras(malId);
  const { has, toggle } = useMyList();
  const inList = anime ? has(anime.malId) : false;
  const resume = useContinueEpisode(malId);

  const scrollY = useSharedValue(0);
  const onScroll = useAnimatedScrollHandler((e) => {
    scrollY.value = e.contentOffset.y;
  });

  const kenBurns = useSharedValue(1);
  useEffect(() => {
    if (prefs.reduceMotion) {
      kenBurns.value = 1;
      return;
    }
    kenBurns.value = withRepeat(
      withTiming(1.08, { duration: 10000, easing: Easing.inOut(Easing.quad) }),
      -1,
      true
    );
  }, [kenBurns, prefs.reduceMotion]);

  const imageStyle = useAnimatedStyle(() => ({
    transform: [{ scale: interpolate(scrollY.value, [0, heroH], [1, 1.12], Extrapolation.CLAMP) }],
  }));
  const kenBurnsStyle = useAnimatedStyle(() => ({ transform: [{ scale: kenBurns.value }] }));
  const heroBlurProps = useAnimatedProps(() => ({
    intensity: interpolate(scrollY.value, [0, heroH * 0.8], [0, 30], Extrapolation.CLAMP),
  }));
  const barBgStyle = useAnimatedStyle(() => ({
    opacity: interpolate(scrollY.value, [0, 80], [0, 1], Extrapolation.CLAMP),
  }));
  const barBlurProps = useAnimatedProps(() => ({
    intensity: interpolate(scrollY.value, [0, 80], [0, 50], Extrapolation.CLAMP),
  }));
  const barTitleStyle = useAnimatedStyle(() => ({
    opacity: interpolate(scrollY.value, [heroH * 0.3, heroH * 0.55], [0, 1], Extrapolation.CLAMP),
  }));

  const listAnim = useSharedValue(inList ? 1 : 0);
  useEffect(() => {
    listAnim.value = withSpring(inList ? 1 : 0, { damping: 18, stiffness: 260 });
  }, [inList, listAnim]);
  const bgIdleStyle = useAnimatedStyle(() => ({ opacity: 1 - listAnim.value }));
  const bgActiveStyle = useAnimatedStyle(() => ({ opacity: listAnim.value }));
  const iconAddStyle = useAnimatedStyle(() => ({ opacity: 1 - listAnim.value }));
  const iconCheckStyle = useAnimatedStyle(() => ({ opacity: listAnim.value }));

  const [toast, setToast] = useState<{ key: number; msg: string } | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const showToast = useCallback((msg: string) => {
    if (toastTimer.current) clearTimeout(toastTimer.current);
    setToast({ key: Date.now(), msg });
    toastTimer.current = setTimeout(() => setToast(null), 2200);
  }, []);
  useEffect(() => () => {
    if (toastTimer.current) clearTimeout(toastTimer.current);
  }, []);

  const { play, download, downloadState, isSaved } = useEpisodeActions(anime, showToast);
  const [bulk, setBulk] = useState<{ from: number; to: number } | null>(null);
  const startEp = resume?.episode ?? 1;
  const startSaved = isSaved(startEp);
  const startLabel = resume ? `Continue EP ${resume.episode}` : 'Play EP 1';
  const startSub = resume
    ? resume.duration > 0
      ? `${Math.max(1, Math.round((resume.duration - resume.time) / 60))} min left${startSaved ? ' · saved' : ''}`
      : startSaved
        ? 'Saved offline'
        : null
    : startSaved
      ? 'Saved offline'
      : null;
  const unreleased = anime?.status === 'Not yet aired';
  const startDl = downloadState(startEp);

  const share = useCallback(async () => {
    if (!anime) return;
    const url =
      Platform.OS === 'web' && typeof window !== 'undefined'
        ? window.location.href
        : `https://myanimelist.net/anime/${anime.malId}`;
    if (Platform.OS === 'web') {
      const nav = navigator as Navigator & {
        share?: (data: { title?: string; text?: string; url?: string }) => Promise<void>;
      };
      if (nav.share) {
        try {
          await nav.share({ title: anime.title, text: `${anime.title} — on Tsuki`, url });
        } catch {
          // user dismissed the share sheet
        }
        return;
      }
      try {
        await navigator.clipboard.writeText(url);
        showToast('Link copied to clipboard');
      } catch {
        showToast('Sharing is unavailable here');
      }
    } else {
      try {
        await Share.share({ message: `${anime.title} — on Tsuki\n${url}` });
      } catch {
        // user dismissed the share sheet
      }
    }
  }, [anime, showToast]);

  const openDetail = useCallback(
    (a: Anime) => {
      rememberAnime(a);
      rememberAnimeMeta(a);
      router.push({ pathname: '/anime/[id]', params: { id: String(a.malId) } });
    },
    [router]
  );

  const openSeriesEntry = useCallback(
    (entry: SeriesEntry) => {
      openDetail({
        malId: entry.malId,
        anilistId: entry.anilistId,
        title: entry.title,
        titleEnglish: entry.titleEnglish,
        titleRomaji: entry.titleRomaji,
        titleJapanese: entry.titleJapanese,
        poster: entry.poster,
        banner: null,
        score: null,
        genres: [],
        episodes: entry.episodes,
        format: entry.format,
        status: entry.status,
        synopsis: null,
        season: entry.season,
        seasonYear: entry.seasonYear,
        startYear: entry.startDate?.year ?? undefined,
      });
    },
    [openDetail]
  );

  const openRecommendation = useCallback(
    (r: Recommendation) => {
      openDetail({
        malId: r.animeId,
        title: r.title ?? 'Unknown title',
        poster: r.image,
        banner: null,
        score: null,
        genres: [],
        episodes: null,
        format: null,
        status: null,
        synopsis: null,
      });
    },
    [openDetail]
  );

  const related = useRelated(anime);

  const meta = anime
    ? [
        formatFormat(anime.format),
        anime.episodes ? `${anime.episodes} eps` : null,
        anime.season && anime.seasonYear ? seasonLabel(anime.season, anime.seasonYear) : anime.seasonYear ?? anime.startYear,
      ].filter(Boolean).join('  ·  ')
    : '';
  const alternateTitle = anime
    ? [...new Set([anime.titleJapanese, anime.titleRomaji, anime.titleEnglish].filter((title): title is string => !!title && title !== anime.title))].join('  ·  ')
    : '';

  const people = extras.characters.filter((c) => c.name && c.image);
  const themeCount = (extras.themes?.opening?.length ?? 0) + (extras.themes?.ending?.length ?? 0);
  const recItems = extras.recommendations.filter((r) => r.title && r.image);
  const hasLinks = extras.streaming.length > 0 || extras.external.length > 0 || (info?.streamingPlatforms?.length ?? 0) > 0;
  const totalEp = anime?.episodes ?? info?.episodes ?? null;

  return (
    <View style={styles.root}>
      {isLoading ? (
        <DetailSkeleton heroH={heroH} />
      ) : isError || !anime || !Number.isFinite(malId) ? (
        <ErrorState message="This title couldn’t be loaded from the vault." onRetry={refetch} />
      ) : (
        <Animated.ScrollView
          onScroll={onScroll}
          scrollEventThrottle={16}
          showsVerticalScrollIndicator={false}
          contentContainerStyle={styles.scrollContent}
        >
          <View style={{ height: heroH, width: '100%', backgroundColor: colors.bg, overflow: 'hidden' }}>
            <Animated.View style={[StyleSheet.absoluteFill, imageStyle]}>
              <Animated.View style={[StyleSheet.absoluteFill, kenBurnsStyle]}>
                {anime.banner || anime.poster ? (
                  <Image
                    source={{ uri: anime.banner ?? anime.poster ?? undefined }}
                    style={StyleSheet.absoluteFill}
                    contentFit="cover"
                    transition={420}
                    cachePolicy="memory-disk"
                    recyclingKey={`detail-bg-${malId}`}
                  />
                ) : (
                  <View style={styles.artFallback}>
                    <MoonMark size={40} dim />
                  </View>
                )}
              </Animated.View>
            </Animated.View>
            <AnimatedBlur intensity={0} tint={colors.blurTint} animatedProps={heroBlurProps} style={StyleSheet.absoluteFill} pointerEvents="none" />
            <LinearGradient colors={[`rgba(${colors.bgRgb},0.62)`, `rgba(${colors.bgRgb},0)`]} style={styles.topScrim} pointerEvents="none" />
            <LinearGradient
              colors={[`rgba(${colors.bgRgb},0)`, `rgba(${colors.bgRgb},0.55)`, colors.bg]}
              locations={[0, 0.55, 1]}
              style={styles.bottomScrim}
              pointerEvents="none"
            />
          </View>

          <View style={styles.body}>
            <Animated.View entering={prefs.reduceMotion ? undefined : FadeInUp.duration(520).springify().damping(20)} style={styles.identity}>
              <View style={styles.posterCard}>
                {anime.poster ? (
                  <Image
                    source={{ uri: anime.poster }}
                    style={StyleSheet.absoluteFill}
                    contentFit="cover"
                    transition={380}
                    cachePolicy="memory-disk"
                    recyclingKey={`detail-poster-${malId}`}
                  />
                ) : (
                  <View style={styles.artFallback}>
                    <MoonMark size={26} dim />
                  </View>
                )}
                <View style={styles.posterBorder} pointerEvents="none" />
              </View>
              <View style={styles.identityInfo}>
                <View style={styles.metaRow}>
                  <StatusChip status={anime.status} />
                  {!!meta && <Text style={styles.metaText} numberOfLines={1}>{meta}</Text>}
                </View>
                <Text style={styles.title} numberOfLines={4}>{anime.title}</Text>
                {!!alternateTitle && <Text style={styles.alternateTitle} numberOfLines={2}>{alternateTitle}</Text>}
                {anime.score ? (
                  <View style={styles.scoreRow}>
                    <ScoreRing score={anime.score} size={40} stroke={3.5} />
                    <View>
                      <Text style={styles.scoreLabel}>Community score</Text>
                      <Text style={styles.scoreSub}>AniList · {formatScore(anime.score)} / 10</Text>
                    </View>
                  </View>
                ) : null}
              </View>
            </Animated.View>

            <Animated.View entering={prefs.reduceMotion ? undefined : FadeInUp.delay(70).duration(420).springify().damping(20)} style={styles.playRow}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={unreleased ? 'Not yet aired' : `${startLabel} of ${anime.title}`}
                disabled={unreleased}
                style={({ pressed }) => [styles.playBtn, unreleased && styles.playBtnOff, pressed && { transform: [{ scale: 0.985 }] }]}
                onPress={() => play(startEp, startSaved)}
              >
                {!unreleased && (
                  <LinearGradient
                    colors={[colors.accentHi, colors.accent]}
                    start={{ x: 0, y: 0 }}
                    end={{ x: 1, y: 1 }}
                    style={StyleSheet.absoluteFill}
                    pointerEvents="none"
                  />
                )}
                <Ionicons name={unreleased ? 'time-outline' : 'play'} size={17} color={unreleased ? colors.textFaint : colors.onAccent} />
                <View style={styles.playTextWrap}>
                  <Text style={[styles.playText, unreleased && styles.playTextOff]}>
                    {unreleased ? 'Not yet aired' : startLabel}
                  </Text>
                  {!!startSub && !unreleased && <Text style={styles.playSub}>{startSub}</Text>}
                </View>
                {resume && resume.duration > 0 && (
                  <View style={styles.playProgress} pointerEvents="none">
                    <View style={[styles.playProgressFill, { width: `${Math.min(100, (resume.time / resume.duration) * 100)}%` }]} />
                  </View>
                )}
              </Pressable>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`${startDl.label} episode ${startEp}`}
                disabled={unreleased}
                style={({ pressed }) => [styles.dlSquare, startDl.busy && styles.dlSquareBusy, pressed && { transform: [{ scale: 0.94 }] }]}
                onPress={() => download(startEp)}
              >
                <Ionicons name={startDl.icon} size={18} color={startDl.busy ? colors.accentHi : colors.text} />
              </Pressable>
            </Animated.View>

            <Animated.View entering={prefs.reduceMotion ? undefined : FadeInUp.delay(110).duration(420).springify().damping(20)} style={styles.actions}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={inList ? 'Remove from My List' : 'Add to My List'}
                style={({ pressed }) => [styles.listBtn, pressed && { transform: [{ scale: 0.98 }] }]}
                onPress={() => toggle(anime)}
              >
                <Animated.View style={[styles.listBgIdle, bgIdleStyle]} />
                <Animated.View style={[styles.listBgActive, bgActiveStyle]} />
                <View style={styles.listIcon}>
                  <Animated.View style={[styles.listIconAbs, iconAddStyle]}>
                    <Ionicons name="add" size={18} color={colors.ctaText} />
                  </Animated.View>
                  <Animated.View style={[styles.listIconAbs, iconCheckStyle]}>
                    <Ionicons name="checkmark" size={18} color={colors.accentHi} />
                  </Animated.View>
                </View>
                <Text style={[styles.listText, inList ? styles.listTextActive : null]}>
                  {inList ? 'In My List' : 'Add to My List'}
                </Text>
              </Pressable>
              <GlassButton icon="share-outline" label="Share" onPress={share} />
            </Animated.View>

            {(franchise.isPending || franchise.entries.length > 1) && (
              <Section
                title="Series timeline"
                kicker={franchise.isPending ? 'Finding seasons' : `${franchise.entries.length} entries`}
                delay={140}
                bleed
              >
                {franchise.isPending ? (
                  <Shimmer style={styles.timelineSkeleton} borderRadius={17} />
                ) : (
                  <SeasonTimeline malId={malId} entries={franchise.entries} onOpen={openSeriesEntry} />
                )}
              </Section>
            )}

            <Section title="Episodes" kicker={totalEp ? `${totalEp} total` : 'Browse'} delay={170}>
              <EpisodeSelector
                malId={malId}
                total={totalEp}
                onPlay={(ep) => play(ep, isSaved(ep))}
                onDownload={download}
                onBulk={(from, to) => setBulk({ from, to })}
                downloadState={downloadState}
              />
            </Section>

            {!!anime.synopsis && (
              <Section title="Synopsis" delay={180}>
                <View style={styles.synopsisPanel}>
                  <Synopsis text={anime.synopsis} />
                </View>
              </Section>
            )}

            {(infoPending || info) && (
              <Section title="About" kicker="Metadata" delay={200}>
                {infoPending || !info ? (
                  <DetailsSkeleton />
                ) : (
                  <Animated.View entering={prefs.reduceMotion ? undefined : FadeIn.duration(320)}>
                    <DetailsGrid info={info} />
                  </Animated.View>
                )}
                {!!anime.genres.length && (
                  <View style={styles.genres}>
                    {anime.genres.map((g) => (
                      <Pressable
                        key={g}
                        accessibilityRole="button"
                        accessibilityLabel={`Browse ${g}`}
                        style={({ pressed }) => [styles.genreChip, pressed && { opacity: 0.7 }]}
                        onPress={() => router.push({ pathname: '/genre/[name]', params: { name: g } })}
                      >
                        <Text style={styles.genreText}>{g}</Text>
                        <Ionicons name="chevron-forward" size={10} color={colors.violet} />
                      </Pressable>
                    ))}
                  </View>
                )}
              </Section>
            )}

            {(extras.pending.characters || people.length > 0) && (
              <Section title="Characters & Voices" kicker={people.length ? `${people.length} cast` : undefined} delay={220} bleed>
                {extras.pending.characters ? (
                  <CharactersSkeleton />
                ) : (
                  <Animated.View entering={prefs.reduceMotion ? undefined : FadeIn.duration(320)}>
                    <CharactersRow characters={extras.characters} />
                  </Animated.View>
                )}
              </Section>
            )}

            {(extras.pending.themes || themeCount > 0) && (
              <Section
                title="Theme Songs"
                kicker={themeCount ? `${extras.themes?.opening?.length ?? 0} OP · ${extras.themes?.ending?.length ?? 0} ED` : undefined}
                delay={240}
              >
                {extras.pending.themes || !extras.themes ? (
                  <ThemesSkeleton />
                ) : (
                  <Animated.View entering={prefs.reduceMotion ? undefined : FadeIn.duration(320)}>
                    <ThemesList themes={extras.themes} />
                  </Animated.View>
                )}
              </Section>
            )}

            {(extras.pending.recommendations || recItems.length > 0) && (
              <Section title="Recommended" kicker="Fans also like" delay={260} bleed>
                {extras.pending.recommendations ? (
                  <RecsSkeleton />
                ) : (
                  <Animated.View entering={prefs.reduceMotion ? undefined : FadeIn.duration(320)}>
                    <RecommendationsRow recs={extras.recommendations} onOpen={openRecommendation} />
                  </Animated.View>
                )}
              </Section>
            )}

            {(related.pending || related.items.length > 0) && (
              <Section title={related.label} delay={280} bleed>
                {related.pending ? (
                  <RecsSkeleton />
                ) : (
                  <ScrollView
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    contentContainerStyle={styles.relatedRow}
                    decelerationRate="fast"
                  >
                    {related.items.map((a) => (
                      <AnimeCard key={a.malId} item={a} width={124} onPress={openDetail} />
                    ))}
                  </ScrollView>
                )}
              </Section>
            )}

            {(extras.pending.links || hasLinks) && (
              <Section title="Where to Watch" kicker="External" delay={300}>
                {extras.pending.links ? (
                  <LinksSkeleton />
                ) : (
                  <Animated.View entering={prefs.reduceMotion ? undefined : FadeIn.duration(320)}>
                    <LinksRow streaming={extras.streaming} external={extras.external} platforms={info?.streamingPlatforms ?? []} />
                  </Animated.View>
                )}
              </Section>
            )}

            <Animated.View entering={prefs.reduceMotion ? undefined : FadeIn.delay(460).duration(500)} style={styles.footer}>
              <MoonMark size={18} dim />
              <Text style={styles.footerBrand}>TSUKI</Text>
              <Text style={styles.footerSub}>AniList · MyAnimeList · on-device</Text>
            </Animated.View>
          </View>
        </Animated.ScrollView>
      )}

      <View style={[styles.topWrap, { paddingTop: insets.top + 8 }]} pointerEvents="box-none">
        <Animated.View style={[StyleSheet.absoluteFill, styles.topBg, barBgStyle]} pointerEvents="none">
          <AnimatedBlur intensity={0} tint={colors.blurTint} animatedProps={barBlurProps} style={StyleSheet.absoluteFill} />
          <View style={styles.hairline} />
        </Animated.View>
        <View style={styles.topRow}>
          <GlassButton icon="chevron-back" label="Go back" onPress={() => router.back()} />
          <Animated.Text numberOfLines={1} style={[styles.barTitle, barTitleStyle]}>
            {anime?.title ?? ''}
          </Animated.Text>
          <GlassButton icon="share-outline" label="Share" onPress={share} />
        </View>
      </View>

      {bulk && anime && (
        <BulkDownloadSheet
          anime={anime}
          total={totalEp}
          initial={bulk}
          onClose={() => setBulk(null)}
          notify={showToast}
        />
      )}

      {toast && (
        <Animated.View
          key={toast.key}
          entering={prefs.reduceMotion ? undefined : FadeInDown.duration(320).springify().damping(18)}
          style={[styles.toastWrap, { top: insets.top + 62 }]}
          pointerEvents="none"
        >
          <View style={styles.toast}>
            <BlurView intensity={50} tint={colors.blurTint} style={StyleSheet.absoluteFill} />
            <Ionicons name="checkmark-circle" size={14} color={colors.success} />
            <Text style={styles.toastText}>{toast.msg}</Text>
          </View>
        </Animated.View>
      )}
    </View>
  );
}

function useRelated(anime: Anime | null) {
  const seasonQuery = useQuery({
    queryKey: ['season'],
    queryFn: getSeason,
    staleTime: 10 * 60 * 1000,
  });
  return useMemo(() => {
    const data = seasonQuery.data;
    if (!data || !anime) return { items: [] as Anime[], label: 'More like this', pending: seasonQuery.isPending };
    const all = data.media
      .map((m) => normalizeSeason(m, data.seasonYear))
      .filter((a): a is Anime => a !== null && a.malId !== anime.malId);
    const shared = (a: Anime) => a.genres.filter((g) => anime.genres.includes(g)).length;
    const matches = all
      .filter((a) => shared(a) > 0)
      .sort((a, b) => shared(b) - shared(a) || (b.score ?? 0) - (a.score ?? 0))
      .slice(0, 12);
    if (matches.length >= 4) return { items: matches, label: 'More like this', pending: false };
    return { items: all.slice(0, 12), label: 'Trending this season', pending: false };
  }, [seasonQuery.data, seasonQuery.isPending, anime]);
}

function Section({
  title,
  kicker,
  delay,
  bleed,
  children,
}: {
  title: string;
  kicker?: string;
  delay: number;
  bleed?: boolean;
  children: ReactNode;
}) {
  const { colors, prefs } = usePrefs();
  const styles = useThemedStyles(makeStyles);
  return (
    <Animated.View
      entering={prefs.reduceMotion ? undefined : FadeInUp.delay(delay).duration(400).springify().damping(20)}
      style={[styles.section, bleed && styles.sectionBleed]}
    >
      <View style={[styles.sectionHead, bleed && styles.sectionHeadBleed]}>
        <LinearGradient
          colors={[colors.accentHi, colors.violet]}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 0 }}
          style={styles.sectionDash}
        />
        <Text style={styles.sectionTitle}>{title}</Text>
        {!!kicker && <Text style={styles.sectionKicker}>{kicker}</Text>}
      </View>
      {children}
    </Animated.View>
  );
}

function Synopsis({ text }: { text: string }) {
  const { colors } = usePrefs();
  const styles = useThemedStyles(makeStyles);
  const [fullH, setFullH] = useState(0);
  const [expanded, setExpanded] = useState(false);
  const progress = useSharedValue(0);
  const needsToggle = fullH > SYNOPSIS_COLLAPSED + 14;

  const boxStyle = useAnimatedStyle(() => ({
    height: fullH === 0 ? SYNOPSIS_COLLAPSED : interpolate(progress.value, [0, 1], [SYNOPSIS_COLLAPSED, fullH], Extrapolation.CLAMP),
  }));
  const fadeStyle = useAnimatedStyle(() => ({ opacity: 1 - progress.value }));
  const chevStyle = useAnimatedStyle(() => ({
    transform: [{ rotate: `${interpolate(progress.value, [0, 1], [0, 180])}deg` }],
  }));

  const toggle = () => {
    setExpanded(!expanded);
    progress.value = withTiming(expanded ? 0 : 1, { duration: 320, easing: Easing.inOut(Easing.quad) });
  };

  return (
    <View>
      <Animated.View style={[styles.synopsisBox, boxStyle]}>
        <Text style={styles.synopsis} onLayout={(e) => setFullH(e.nativeEvent.layout.height)}>
          {text}
        </Text>
      </Animated.View>
      <Animated.View style={[styles.synopsisFade, fadeStyle]} pointerEvents="none">
        <LinearGradient colors={['transparent', colors.surface]} style={StyleSheet.absoluteFill} />
      </Animated.View>
      {needsToggle && (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={expanded ? 'Show less' : 'Read more'}
          style={({ pressed }) => [styles.readMore, pressed && { opacity: 0.7 }]}
          onPress={toggle}
        >
          <Text style={styles.readMoreText}>{expanded ? 'Show less' : 'Read more'}</Text>
          <Animated.View style={chevStyle}>
            <Ionicons name="chevron-down" size={12} color={colors.accentHi} />
          </Animated.View>
        </Pressable>
      )}
    </View>
  );
}

function DetailSkeleton({ heroH }: { heroH: number }) {
  const styles = useThemedStyles(makeStyles);
  return (
    <View>
      <Shimmer style={{ width: '100%', height: heroH }} borderRadius={0} />
      <View style={styles.skelBody}>
        <View style={styles.identity}>
          <Shimmer style={styles.posterCard} borderRadius={16} />
          <View style={styles.identityInfo}>
            <Shimmer style={styles.skelChip} borderRadius={999} />
            <Shimmer style={styles.skelTitle} borderRadius={8} />
            <Shimmer style={[styles.skelTitle, { width: '70%' }]} borderRadius={8} />
            <Shimmer style={styles.skelScore} borderRadius={999} />
          </View>
        </View>
        <Shimmer style={styles.skelAction} borderRadius={14} />
        <Shimmer style={styles.skelDeckHead} borderRadius={10} />
        <ShimmerGrid count={32} columns={8} gap={5} />
        <Shimmer style={styles.skelPanel} borderRadius={16} />
      </View>
    </View>
  );
}

const makeStyles = (colors: Palette) => ({
  root: {
    flex: 1,
    backgroundColor: colors.bg,
  },
  scrollContent: {
    paddingBottom: 60,
  },
  artFallback: {
    flex: 1,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    backgroundColor: colors.surface,
  },
  topScrim: {
    position: 'absolute' as const,
    top: 0,
    left: 0,
    right: 0,
    height: 130,
  },
  bottomScrim: {
    position: 'absolute' as const,
    left: 0,
    right: 0,
    bottom: 0,
    height: '72%',
  },
  body: {
    paddingHorizontal: gutter,
  },
  identity: {
    flexDirection: 'row' as const,
    gap: 15,
    marginTop: -78,
  },
  posterCard: {
    width: 108,
    height: 162,
    borderRadius: 16,
    overflow: 'hidden' as const,
    backgroundColor: colors.surface,
    boxShadow: `0px 14px 34px ${colors.shadow}`,
  },
  posterBorder: {
    position: 'absolute' as const,
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.hairlineHi,
  },
  identityInfo: {
    flex: 1,
    paddingTop: 84,
    gap: 8,
  },
  metaRow: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 8,
  },
  metaText: {
    flex: 1,
    fontFamily: font.semi,
    fontSize: 11,
    color: colors.textDim,
    letterSpacing: 0.3,
  },
  title: {
    fontFamily: font.displayBold,
    fontSize: 25,
    lineHeight: 30,
    color: colors.text,
    letterSpacing: -0.4,
  },
  alternateTitle: {
    fontFamily: font.regular,
    fontSize: 10.5,
    lineHeight: 15,
    color: colors.textFaint,
  },
  timelineSkeleton: {
    height: 142,
    marginHorizontal: gutter,
  },
  scoreRow: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 10,
    marginTop: 2,
  },
  scoreLabel: {
    fontFamily: font.semi,
    fontSize: 11.5,
    color: colors.text,
    letterSpacing: 0.2,
  },
  scoreSub: {
    marginTop: 1,
    fontFamily: font.medium,
    fontSize: 10,
    color: colors.textFaint,
    letterSpacing: 0.3,
  },
  actions: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 10,
    marginTop: 10,
  },
  playRow: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 10,
    marginTop: 18,
  },
  playBtn: {
    flex: 1,
    height: 52,
    borderRadius: 15,
    overflow: 'hidden' as const,
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    gap: 9,
    backgroundColor: colors.accent,
  },
  playBtnOff: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.hairline,
  },
  playTextWrap: {
    gap: 1,
  },
  playText: {
    fontFamily: font.displayBold,
    fontSize: 14,
    color: colors.onAccent,
    letterSpacing: 0.1,
  },
  playTextOff: {
    color: colors.textFaint,
  },
  playSub: {
    fontFamily: font.medium,
    fontSize: 9.5,
    letterSpacing: 0.3,
    color: colors.onAccent,
    opacity: 0.82,
  },
  playProgress: {
    position: 'absolute' as const,
    left: 0,
    right: 0,
    bottom: 0,
    height: 3,
    backgroundColor: 'rgba(0,0,0,0.22)',
  },
  playProgressFill: {
    height: '100%',
    backgroundColor: colors.onAccent,
    opacity: 0.9,
  },
  dlSquare: {
    width: 52,
    height: 52,
    borderRadius: 15,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.hairlineHi,
  },
  dlSquareBusy: {
    backgroundColor: colors.accentSoft,
    borderColor: colors.accentBorder,
  },
  listBtn: {
    flex: 1,
    height: 46,
    borderRadius: 14,
    overflow: 'hidden' as const,
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    gap: 8,
  },
  listBgIdle: {
    position: 'absolute' as const,
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: colors.ctaBg,
  },
  listBgActive: {
    position: 'absolute' as const,
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: colors.accentSoft,
    borderWidth: 1,
    borderColor: colors.accentBorder,
    borderRadius: 14,
  },
  listIcon: {
    width: 18,
    height: 18,
  },
  listIconAbs: {
    position: 'absolute' as const,
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
  },
  listText: {
    fontFamily: font.semi,
    fontSize: 13.5,
    color: colors.ctaText,
    letterSpacing: 0.2,
  },
  listTextActive: {
    color: colors.accentHi,
  },
  section: {
    marginTop: 28,
  },
  sectionBleed: {
    marginHorizontal: -gutter,
  },
  sectionHead: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 8,
    marginBottom: 13,
  },
  sectionHeadBleed: {
    paddingHorizontal: gutter,
  },
  sectionDash: {
    width: 20,
    height: 3,
    borderRadius: 2,
  },
  sectionTitle: {
    fontFamily: font.semi,
    fontSize: 16,
    color: colors.text,
    letterSpacing: 0.2,
  },
  sectionKicker: {
    flex: 1,
    textAlign: 'right' as const,
    fontFamily: font.medium,
    fontSize: 9.5,
    letterSpacing: 1,
    textTransform: 'uppercase' as const,
    color: colors.textFaint,
  },
  synopsisPanel: {
    backgroundColor: colors.surface,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: colors.hairline,
    padding: 14,
  },
  synopsisBox: {
    overflow: 'hidden' as const,
  },
  synopsis: {
    fontFamily: font.regular,
    fontSize: 13,
    lineHeight: 20,
    color: colors.textDim,
  },
  synopsisFade: {
    position: 'absolute' as const,
    left: 0,
    right: 0,
    top: SYNOPSIS_COLLAPSED - 30,
    height: 30,
  },
  readMore: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 5,
    marginTop: 9,
    alignSelf: 'flex-start' as const,
  },
  readMoreText: {
    fontFamily: font.semi,
    fontSize: 12,
    color: colors.accentHi,
    letterSpacing: 0.2,
  },
  genres: {
    flexDirection: 'row' as const,
    flexWrap: 'wrap' as const,
    gap: 8,
    marginTop: 12,
  },
  genreChip: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 5,
    paddingHorizontal: 13,
    paddingVertical: 7,
    borderRadius: 999,
    backgroundColor: colors.violetSoft,
    borderWidth: 1,
    borderColor: colors.violetBorder,
  },
  genreText: {
    fontFamily: font.medium,
    fontSize: 11.5,
    color: colors.violet,
  },
  relatedRow: {
    paddingHorizontal: gutter,
    gap: 12,
  },
  footer: {
    alignItems: 'center' as const,
    gap: 7,
    marginTop: 36,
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
  topWrap: {
    position: 'absolute' as const,
    top: 0,
    left: 0,
    right: 0,
    zIndex: 30,
  },
  topBg: {
    backgroundColor: colors.glass,
  },
  hairline: {
    position: 'absolute' as const,
    bottom: 0,
    left: 0,
    right: 0,
    height: 1,
    backgroundColor: colors.hairline,
  },
  topRow: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 12,
    paddingHorizontal: gutter,
    paddingBottom: 10,
  },
  barTitle: {
    flex: 1,
    textAlign: 'center' as const,
    fontFamily: font.semi,
    fontSize: 13.5,
    color: colors.text,
    letterSpacing: 0.2,
  },
  toastWrap: {
    position: 'absolute' as const,
    left: 0,
    right: 0,
    alignItems: 'center' as const,
    zIndex: 40,
  },
  toast: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 7,
    paddingHorizontal: 15,
    paddingVertical: 9,
    borderRadius: 999,
    overflow: 'hidden' as const,
    backgroundColor: colors.glass,
    borderWidth: 1,
    borderColor: colors.hairline,
  },
  toastText: {
    fontFamily: font.medium,
    fontSize: 12,
    color: colors.text,
  },
  skelBody: {
    paddingHorizontal: gutter,
    gap: 14,
  },
  skelChip: {
    height: 18,
    width: 90,
  },
  skelTitle: {
    height: 22,
    width: '95%',
  },
  skelScore: {
    height: 40,
    width: 40,
    marginTop: 4,
  },
  skelAction: {
    height: 46,
    marginTop: 4,
  },
  skelDeckHead: {
    height: 26,
    width: '60%',
    marginTop: 14,
  },
  skelPanel: {
    height: 98,
  },
});