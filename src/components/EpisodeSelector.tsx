import { memo, useEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import Animated, {
  Extrapolation,
  FadeIn,
  interpolate,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { Image } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { getAnilistEpisodes, getEpisodeMeta, getEpisodeTotal, getMalEpisodes } from '../api/anivault';
import type { MalEpisode } from '../api/types';
import { useWatched } from '../store/watched';
import { font, type Palette } from '../theme';
import { usePrefs, useThemedStyles } from '../store/prefs';
import { LangToggle } from './LangToggle';
import { Shimmer, ShimmerGrid } from './Skeleton';

const PAGE_SIZE = 100;
const COLS = 8;
const HOUR = 60 * 60 * 1000;

interface Props {
  malId: number;
  total: number | null;
  onPlay?: (episode: number) => void;
  onDownload?: (episode: number) => void;
  onBulk?: (from: number, to: number) => void;
  downloadState?: (episode: number) => { label: string; icon: keyof typeof Ionicons.glyphMap; busy: boolean } | null;
}

type Episode = MalEpisode & { num: number };

export function EpisodeSelector({ malId, total, onPlay, onDownload, onBulk, downloadState }: Props) {
  const { colors, prefs, set } = usePrefs();
  const styles = useThemedStyles(makeStyles);
  const [page, setPage] = useState(1);
  const [picked, setPicked] = useState<number | null>(null);
  const [rangesOpen, setRangesOpen] = useState(false);
  const [jump, setJump] = useState('');
  const { isWatched, countFor, toggle, markAll, clear } = useWatched();

  const epsQuery = useQuery({
    queryKey: ['mal-episodes', malId, page],
    queryFn: () => getMalEpisodes(malId, page),
    staleTime: HOUR,
    placeholderData: keepPreviousData,
  });
  const thumbsQuery = useQuery({
    queryKey: ['anilist-episodes', malId],
    queryFn: () => getAnilistEpisodes(malId),
    staleTime: HOUR,
  });
  const totalQuery = useQuery({
    queryKey: ['episode-total', malId],
    queryFn: () => getEpisodeTotal(malId),
    staleTime: HOUR,
    retry: 1,
  });

  const thumbMap = useMemo(() => {
    const map = new Map<number, string>();
    (thumbsQuery.data?.episodes ?? []).forEach((e, i) => {
      if (!e.thumbnail) return;
      const n = Number(e.title?.match(/^Episode\s+(\d+)/i)?.[1] ?? i + 1);
      if (!map.has(n)) map.set(n, e.thumbnail);
    });
    return map;
  }, [thumbsQuery.data]);

  const episodes: Episode[] = useMemo(
    () =>
      epsQuery.isPlaceholderData
        ? []
        : (epsQuery.data ?? []).map((e, i) => ({ ...e, num: (page - 1) * PAGE_SIZE + i + 1 })),
    [epsQuery.data, epsQuery.isPlaceholderData, page]
  );

  // Derived, not stored: paging keeps the pick when it exists, otherwise falls to the next unwatched.
  const selected =
    picked != null && episodes.some((e) => e.num === picked)
      ? picked
      : (episodes.find((e) => !isWatched(malId, e.num))?.num ?? episodes[0]?.num ?? null);

  const metaQuery = useQuery({
    queryKey: ['episode-meta', malId, selected],
    queryFn: () => getEpisodeMeta(malId, selected as number),
    enabled: selected != null && !thumbMap.has(selected),
    staleTime: HOUR,
  });

  const watchedCount = countFor(malId);
  const loadedCount = (page - 1) * PAGE_SIZE + episodes.length;
  const totalKnown = total ?? totalQuery.data ?? (episodes.length < PAGE_SIZE && !epsQuery.isPending ? loadedCount : null);
  const pages = totalKnown ? Math.max(1, Math.ceil(totalKnown / PAGE_SIZE)) : episodes.length === PAGE_SIZE ? page + 1 : page;
  const upNext = episodes.find((e) => !isWatched(malId, e.num)) ?? null;
  const rangeStart = (page - 1) * PAGE_SIZE + 1;
  const rangeEnd = Math.min(page * PAGE_SIZE, totalKnown ?? page * PAGE_SIZE);

  const progress = useSharedValue(0);
  useEffect(() => {
    progress.value = withTiming(totalKnown ? Math.min(1, watchedCount / totalKnown) : 0, { duration: 500 });
  }, [watchedCount, totalKnown, progress]);
  const barStyle = useAnimatedStyle(() => ({
    width: `${interpolate(progress.value, [0, 1], [0, 100], Extrapolation.CLAMP)}%`,
  }));
  const caretStyle = useAnimatedStyle(() => ({
    transform: [{ rotate: rangesOpen ? '180deg' : '0deg' }],
  }));

  const current = episodes.find((e) => e.num === selected) ?? null;
  const panelTitle = current?.title ?? metaQuery.data?.title ?? null;
  const panelJapanese = current?.titleJapanese ?? metaQuery.data?.titleJapanese ?? null;
  const panelAired = current?.aired ?? metaQuery.data?.aired ?? null;
  const panelFiller = current?.filler ?? metaQuery.data?.filler ?? false;
  const panelRecap = current?.recap ?? metaQuery.data?.recap ?? false;
  const panelThumb = (selected != null ? thumbMap.get(selected) : undefined) ?? metaQuery.data?.thumbnail ?? null;
  const panelWatched = selected != null && isWatched(malId, selected);
  const dl = selected != null ? downloadState?.(selected) ?? null : null;

  const goJump = () => {
    const n = Number.parseInt(jump, 10);
    if (!Number.isFinite(n) || n < 1) return;
    const cap = totalKnown ?? Math.max(n, loadedCount);
    const target = Math.min(n, cap);
    setPage(Math.ceil(target / PAGE_SIZE));
    setPicked(target);
    setJump('');
    setRangesOpen(false);
  };

  if (epsQuery.isPending) {
    return <SelectorSkeleton rows={Math.ceil(Math.min(total ?? PAGE_SIZE, PAGE_SIZE) / COLS)} />;
  }

  if (epsQuery.isError) {
    return (
      <View style={styles.noteCard}>
        <Ionicons name="cloud-offline-outline" size={16} color={colors.textFaint} />
        <Text style={styles.noteText}>Episode list unavailable right now.</Text>
        <Pressable accessibilityRole="button" accessibilityLabel="Retry episode list" style={styles.retry} onPress={() => epsQuery.refetch()}>
          <Text style={styles.retryText}>Retry</Text>
        </Pressable>
      </View>
    );
  }

  if (!episodes.length && !epsQuery.isPlaceholderData) {
    return (
      <View style={styles.noteCard}>
        <Ionicons name="calendar-outline" size={16} color={colors.textFaint} />
        <Text style={styles.noteText}>
          {total ? `${total} episodes planned — listings appear once the show airs.` : 'Episode listings will appear once the show airs.'}
        </Text>
      </View>
    );
  }

  return (
    <View style={styles.deck}>
      <View style={styles.headRow}>
        <View style={styles.countWrap}>
          <Text style={styles.countBig}>{watchedCount}</Text>
          <Text style={styles.countSub}>{totalKnown ? `/ ${totalKnown} watched` : 'watched'}</Text>
        </View>
        {upNext ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Continue with episode ${upNext.num}`}
            hitSlop={6}
            style={({ pressed }) => [styles.nextChip, pressed && { opacity: 0.75 }]}
            onPress={() => setPicked(upNext.num)}
          >
            <Ionicons name="play-forward" size={10} color={colors.accentHi} />
            <Text style={styles.nextChipText}>EP {upNext.num}</Text>
          </Pressable>
        ) : (
          <View style={styles.caughtChip}>
            <Ionicons name="checkmark-circle" size={10} color={colors.success} />
            <Text style={styles.caughtChipText}>Caught up</Text>
          </View>
        )}
        <View style={styles.headActions}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Mark all episodes watched"
            hitSlop={6}
            style={({ pressed }) => [styles.miniBtn, pressed && { opacity: 0.6 }]}
            onPress={() => markAll(malId, totalKnown ? Array.from({ length: totalKnown }, (_, i) => i + 1) : episodes.map((e) => e.num))}
          >
            <Ionicons name="checkmark-done" size={14} color={colors.success} />
          </Pressable>
          {watchedCount > 0 && (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Reset watch progress"
              hitSlop={6}
              style={({ pressed }) => [styles.miniBtn, pressed && { opacity: 0.6 }]}
              onPress={() => clear(malId)}
            >
              <Ionicons name="refresh" size={13} color={colors.textFaint} />
            </Pressable>
          )}
        </View>
      </View>
      <View style={styles.progressTrack}>
        <Animated.View style={[styles.progressFill, barStyle]} />
      </View>

      <View style={styles.dlToolbar}>
        <LangToggle compact value={prefs.downloadAudio} onChange={(v) => set('downloadAudio', v)} />
        <View style={styles.toolbarSpacer} />
        {!!onBulk && (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Bulk download episodes"
            hitSlop={8}
            style={({ pressed }) => [styles.bulkChip, pressed && { opacity: 0.75 }]}
            onPress={() => onBulk(rangeStart, rangeEnd)}
          >
            <Ionicons name="download-outline" size={12} color={colors.accentHi} />
            <Text style={styles.bulkChipText}>Bulk download</Text>
          </Pressable>
        )}
      </View>

      <View style={styles.pagerRow}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Previous episode range"
          hitSlop={8}
          disabled={page <= 1}
          style={({ pressed }) => [styles.pagerBtn, page <= 1 && styles.pagerBtnOff, pressed && { opacity: 0.6 }]}
          onPress={() => setPage((p) => Math.max(1, p - 1))}
        >
          <Ionicons name="chevron-back" size={14} color={page <= 1 ? colors.textFaint : colors.text} />
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Toggle episode range map"
          hitSlop={6}
          style={({ pressed }) => [styles.rangeBtn, pressed && { opacity: 0.75 }]}
          onPress={() => setRangesOpen((v) => !v)}
        >
          <Text style={styles.rangeBtnText}>EP {rangeStart}–{rangeEnd}</Text>
          <Animated.View style={caretStyle}>
            <Ionicons name="chevron-down" size={11} color={colors.violet} />
          </Animated.View>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Next episode range"
          hitSlop={8}
          disabled={page >= pages}
          style={({ pressed }) => [styles.pagerBtn, page >= pages && styles.pagerBtnOff, pressed && { opacity: 0.6 }]}
          onPress={() => setPage((p) => Math.min(pages, p + 1))}
        >
          <Ionicons name="chevron-forward" size={14} color={page >= pages ? colors.textFaint : colors.text} />
        </Pressable>
        <View style={styles.jumpWrap}>
          <TextInput
            accessibilityLabel="Jump to episode"
            style={styles.jumpInput}
            value={jump}
            onChangeText={setJump}
            onSubmitEditing={goJump}
            keyboardType="number-pad"
            placeholder="Jump to EP"
            placeholderTextColor={colors.textFaint}
            returnKeyType="go"
            maxLength={5}
          />
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Go to episode"
            style={({ pressed }) => [styles.jumpGo, pressed && { opacity: 0.7 }]}
            onPress={goJump}
          >
            <Ionicons name="arrow-forward" size={12} color={colors.ctaText} />
          </Pressable>
        </View>
      </View>

      {rangesOpen && (
        <Animated.View entering={prefs.reduceMotion ? undefined : FadeIn.duration(220)} style={styles.rangeMap}>
          {Array.from({ length: pages }, (_, i) => i + 1).map((p) => (
            <Pressable
              key={p}
              accessibilityRole="button"
              accessibilityLabel={`Episodes ${(p - 1) * PAGE_SIZE + 1} to ${Math.min(p * PAGE_SIZE, totalKnown ?? p * PAGE_SIZE)}`}
              style={({ pressed }) => [styles.rangeChip, p === page && styles.rangeChipActive, pressed && { opacity: 0.75 }]}
              onPress={() => {
                setPage(p);
                setRangesOpen(false);
              }}
            >
              <Text style={[styles.rangeText, p === page && styles.rangeTextActive]}>
                {(p - 1) * PAGE_SIZE + 1}–{Math.min(p * PAGE_SIZE, totalKnown ?? p * PAGE_SIZE)}
              </Text>
            </Pressable>
          ))}
        </Animated.View>
      )}

      {epsQuery.isPlaceholderData ? (
        <ShimmerGrid count={epsQuery.data?.length ?? PAGE_SIZE} columns={COLS} gap={5} />
      ) : (
        <Animated.View key={`grid-${page}`} entering={prefs.reduceMotion ? undefined : FadeIn.duration(240)} style={styles.grid}>
          {episodes.map((e) => (
            <EpisodeTile
              key={e.num}
              num={e.num}
              title={e.title}
              filler={!!e.filler}
              watched={isWatched(malId, e.num)}
              active={e.num === selected}
              onSelect={setPicked}
            />
          ))}
        </Animated.View>
      )}

      {selected != null && (
        <Animated.View key={`panel-${selected}`} entering={prefs.reduceMotion ? undefined : FadeIn.duration(260)} style={styles.panel}>
          <View style={styles.panelThumb}>
            {panelThumb ? (
              <Image
                source={{ uri: panelThumb }}
                style={StyleSheet.absoluteFill}
                contentFit="cover"
                transition={250}
                cachePolicy="memory-disk"
                recyclingKey={`ep-${malId}-${selected}`}
                blurRadius={prefs.spoilerThumbs && !panelWatched ? 18 : 0}
              />
            ) : metaQuery.isPending ? (
              <Shimmer style={StyleSheet.absoluteFill} borderRadius={0} />
            ) : (
              <View style={styles.panelThumbFallback}>
                <Text style={styles.panelThumbNum}>{String(selected).padStart(2, '0')}</Text>
              </View>
            )}
            <View style={styles.panelEpBadge}>
              <Text style={styles.panelEpBadgeText}>EP {selected}</Text>
            </View>
          </View>
          <View style={styles.panelInfo}>
            <Text style={styles.panelTitle} numberOfLines={2}>{panelTitle ?? `Episode ${selected}`}</Text>
            {!!panelJapanese && <Text style={styles.panelJapanese} numberOfLines={1}>{panelJapanese}</Text>}
            <View style={styles.panelMetaRow}>
              {!!panelAired && <Text style={styles.panelAired}>{panelAired}</Text>}
              {panelFiller && <View style={styles.fillerChip}><Text style={styles.fillerText}>Filler</Text></View>}
              {panelRecap && <View style={styles.recapChip}><Text style={styles.recapText}>Recap</Text></View>}
            </View>
            <View style={styles.panelActions}>
              {!!onPlay && (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`Play episode ${selected}`}
                  style={({ pressed }) => [styles.playBtn, pressed && { opacity: 0.85, transform: [{ scale: 0.97 }] }]}
                  onPress={() => { setPicked(selected); onPlay(selected); }}
                >
                  <Ionicons name="play" size={11} color={colors.onAccent} />
                  <Text style={styles.playBtnText}>{panelWatched ? 'Rewatch' : 'Play'}</Text>
                </Pressable>
              )}
              {!!onDownload && (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={dl?.label ?? `Download episode ${selected}`}
                  style={({ pressed }) => [styles.dlBtn, dl?.busy && styles.dlBtnBusy, pressed && { opacity: 0.8, transform: [{ scale: 0.95 }] }]}
                  onPress={() => { setPicked(selected); onDownload(selected); }}
                >
                  <Ionicons name={dl?.icon ?? 'download-outline'} size={13} color={dl?.busy ? colors.accentHi : colors.textDim} />
                </Pressable>
              )}
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={panelWatched ? `Mark episode ${selected} as unwatched` : `Mark episode ${selected} as watched`}
                style={({ pressed }) => [styles.watchedBtn, panelWatched && styles.watchedBtnActive, pressed && { opacity: 0.8, transform: [{ scale: 0.97 }] }]}
                onPress={() => { setPicked(selected); toggle(malId, selected); }}
              >
                <Ionicons name={panelWatched ? 'checkmark-circle' : 'ellipse-outline'} size={13} color={panelWatched ? colors.success : colors.textDim} />
                {!onPlay && (
                  <Text style={[styles.watchedBtnText, panelWatched && styles.watchedBtnTextActive]}>
                    {panelWatched ? 'Watched' : 'Mark as watched'}
                  </Text>
                )}
              </Pressable>
            </View>
          </View>
        </Animated.View>
      )}

      <View style={styles.legendRow}>
        <View style={styles.legendItem}>
          <View style={[styles.legendDot, { backgroundColor: colors.success }]} />
          <Text style={styles.legendText}>Watched</Text>
        </View>
        <View style={styles.legendItem}>
          <View style={[styles.legendDot, { backgroundColor: colors.warning }]} />
          <Text style={styles.legendText}>Filler</Text>
        </View>
        <View style={styles.legendItem}>
          <View style={[styles.legendDot, { backgroundColor: colors.accent }]} />
          <Text style={styles.legendText}>Selected</Text>
        </View>
      </View>
    </View>
  );
}

const EpisodeTile = memo(function EpisodeTile({
  num,
  title,
  filler,
  watched,
  active,
  onSelect,
}: {
  num: number;
  title: string | null;
  filler: boolean;
  watched: boolean;
  active: boolean;
  onSelect: (num: number) => void;
}) {
  const { colors } = usePrefs();
  const styles = useThemedStyles(makeStyles);
  return (
    <View style={styles.tileSlot}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Select episode ${num}${title ? `: ${title}` : ''}`}
        hitSlop={4}
        android_ripple={{ color: colors.hairline }}
        style={({ pressed }) => [styles.tile, watched && styles.tileWatched, active && styles.tileActive, pressed && { opacity: 0.7 }]}
        onPress={() => onSelect(num)}
      >
        <Text style={[styles.tileNum, watched && styles.tileNumWatched, active && styles.tileNumActive]}>{num}</Text>
        {watched && <View style={styles.dotWatched} />}
        {filler && <View style={styles.dotFiller} />}
      </Pressable>
    </View>
  );
});

function SelectorSkeleton({ rows }: { rows: number }) {
  const { colors } = usePrefs();
  const styles = useThemedStyles(makeStyles);
  return (
    <View style={styles.deck}>
      <Shimmer style={styles.skelHead} borderRadius={10} />
      <Shimmer style={styles.skelBar} borderRadius={3} />
      <Shimmer style={styles.skelToolbar} borderRadius={10} />
      <Shimmer style={styles.skelPager} borderRadius={12} />
      <ShimmerGrid count={rows * COLS} columns={COLS} gap={5} />
      <Shimmer style={styles.skelPanel} borderRadius={16} />
      <View style={styles.legendRow}>
        <View style={styles.legendItem}>
          <View style={[styles.legendDot, { backgroundColor: colors.success }]} />
          <Text style={styles.legendText}>Watched</Text>
        </View>
        <View style={styles.legendItem}>
          <View style={[styles.legendDot, { backgroundColor: colors.warning }]} />
          <Text style={styles.legendText}>Filler</Text>
        </View>
        <View style={styles.legendItem}>
          <View style={[styles.legendDot, { backgroundColor: colors.accent }]} />
          <Text style={styles.legendText}>Selected</Text>
        </View>
      </View>
    </View>
  );
}

const makeStyles = (colors: Palette) => ({
  deck: {
    backgroundColor: colors.surface,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: colors.hairline,
    padding: 14,
    gap: 12,
  },
  headRow: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 8,
    height: 28,
  },
  countWrap: {
    flexDirection: 'row' as const,
    alignItems: 'baseline' as const,
    gap: 5,
    flex: 1,
  },
  countBig: {
    fontVariant: ['tabular-nums' as const],
    fontFamily: font.displayBold,
    fontSize: 20,
    color: colors.text,
  },
  countSub: {
    fontVariant: ['tabular-nums' as const],
    fontFamily: font.medium,
    fontSize: 10.5,
    color: colors.textFaint,
    letterSpacing: 0.3,
  },
  nextChip: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 4,
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 999,
    backgroundColor: colors.accentSoft,
    borderWidth: 1,
    borderColor: colors.accentBorder,
  },
  nextChipText: {
    fontFamily: font.semi,
    fontSize: 10,
    color: colors.accentHi,
    letterSpacing: 0.3,
  },
  caughtChip: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 4,
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 999,
    backgroundColor: colors.successSoft,
    borderWidth: 1,
    borderColor: colors.successBorder,
  },
  caughtChipText: {
    fontFamily: font.semi,
    fontSize: 10,
    color: colors.success,
  },
  headActions: {
    flexDirection: 'row' as const,
    gap: 6,
  },
  miniBtn: {
    width: 27,
    height: 27,
    borderRadius: 14,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    backgroundColor: colors.surfaceHi,
    borderWidth: 1,
    borderColor: colors.hairline,
  },
  progressTrack: {
    height: 4,
    borderRadius: 2,
    backgroundColor: colors.surfaceHi,
    overflow: 'hidden' as const,
  },
  progressFill: {
    height: '100%',
    borderRadius: 2,
    backgroundColor: colors.success,
  },
  dlToolbar: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 8,
    height: 30,
  },
  toolbarSpacer: {
    flex: 1,
  },
  bulkChip: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 5,
    paddingHorizontal: 11,
    height: 28,
    borderRadius: 999,
    backgroundColor: colors.accentSoft,
    borderWidth: 1,
    borderColor: colors.accentBorder,
  },
  bulkChipText: {
    fontFamily: font.semi,
    fontSize: 10.5,
    color: colors.accentHi,
    letterSpacing: 0.2,
  },
  pagerRow: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 7,
  },
  pagerBtn: {
    width: 32,
    height: 32,
    borderRadius: 10,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    backgroundColor: colors.surfaceHi,
    borderWidth: 1,
    borderColor: colors.hairline,
  },
  pagerBtnOff: {
    opacity: 0.45,
  },
  rangeBtn: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 6,
    height: 32,
    paddingHorizontal: 12,
    borderRadius: 10,
    backgroundColor: colors.violetSoft,
    borderWidth: 1,
    borderColor: colors.violetBorder,
  },
  rangeBtnText: {
    fontVariant: ['tabular-nums' as const],
    fontFamily: font.semi,
    fontSize: 11,
    color: colors.violet,
    letterSpacing: 0.4,
  },
  jumpWrap: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    height: 32,
    borderRadius: 10,
    backgroundColor: colors.surfaceHi,
    borderWidth: 1,
    borderColor: colors.hairline,
    paddingLeft: 10,
    paddingRight: 3,
    gap: 4,
  },
  jumpInput: {
    flex: 1,
    minWidth: 0,
    fontFamily: font.medium,
    fontSize: 11,
    color: colors.text,
    paddingVertical: 0,
  },
  jumpGo: {
    width: 26,
    height: 26,
    borderRadius: 8,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    backgroundColor: colors.ctaBg,
  },
  rangeMap: {
    flexDirection: 'row' as const,
    flexWrap: 'wrap' as const,
    gap: 6,
  },
  rangeChip: {
    paddingHorizontal: 10,
    paddingVertical: 5.5,
    borderRadius: 999,
    backgroundColor: colors.surfaceHi,
    borderWidth: 1,
    borderColor: colors.hairline,
  },
  rangeChipActive: {
    backgroundColor: colors.violetSoft,
    borderColor: colors.violetBorder,
  },
  rangeText: {
    fontFamily: font.medium,
    fontSize: 10,
    color: colors.textFaint,
  },
  rangeTextActive: {
    color: colors.violet,
  },
  grid: {
    flexDirection: 'row' as const,
    flexWrap: 'wrap' as const,
  },
  tileSlot: {
    width: `${100 / COLS}%`,
    padding: 2.5,
  },
  tile: {
    aspectRatio: 1,
    borderRadius: 10,
    overflow: 'hidden' as const,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    backgroundColor: colors.surfaceHi,
    borderWidth: 1,
    borderColor: 'transparent',
  },
  tileWatched: {
    backgroundColor: colors.successSoft,
  },
  tileActive: {
    backgroundColor: colors.accent,
    borderColor: colors.accentHi,
  },
  tileNum: {
    fontVariant: ['tabular-nums' as const],
    fontFamily: font.semi,
    fontSize: 11,
    color: colors.textDim,
  },
  tileNumWatched: {
    color: colors.success,
  },
  tileNumActive: {
    color: colors.onAccent,
  },
  dotWatched: {
    position: 'absolute' as const,
    top: 3,
    right: 3,
    width: 5,
    height: 5,
    borderRadius: 3,
    backgroundColor: colors.success,
  },
  dotFiller: {
    position: 'absolute' as const,
    bottom: 3,
    left: 3,
    width: 5,
    height: 5,
    borderRadius: 3,
    backgroundColor: colors.warning,
  },
  panel: {
    flexDirection: 'row' as const,
    gap: 12,
    minHeight: 118,
    backgroundColor: colors.bgElevated,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.hairlineHi,
    padding: 11,
  },
  panelThumb: {
    width: 116,
    height: 76,
    borderRadius: 11,
    overflow: 'hidden' as const,
    backgroundColor: colors.surfaceHi,
  },
  panelThumbFallback: {
    flex: 1,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
  },
  panelThumbNum: {
    fontFamily: font.displayBlack,
    fontSize: 24,
    color: colors.textFaint,
  },
  panelEpBadge: {
    position: 'absolute' as const,
    top: 5,
    left: 5,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 999,
    backgroundColor: 'rgba(5,5,10,0.72)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.14)',
  },
  panelEpBadgeText: {
    fontFamily: font.semi,
    fontSize: 8,
    letterSpacing: 0.8,
    color: colors.white,
  },
  panelInfo: {
    flex: 1,
    gap: 3,
    justifyContent: 'center' as const,
  },
  panelTitle: {
    fontFamily: font.semi,
    fontSize: 12.5,
    lineHeight: 17,
    color: colors.text,
  },
  panelJapanese: {
    fontFamily: font.regular,
    fontSize: 9.5,
    color: colors.textFaint,
  },
  panelMetaRow: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 6,
    flexWrap: 'wrap' as const,
  },
  panelAired: {
    fontFamily: font.medium,
    fontSize: 9.5,
    color: colors.textDim,
  },
  fillerChip: {
    paddingHorizontal: 6,
    paddingVertical: 1.5,
    borderRadius: 999,
    backgroundColor: colors.warningSoft,
  },
  fillerText: {
    fontFamily: font.semi,
    fontSize: 7.5,
    letterSpacing: 0.5,
    color: colors.warning,
    textTransform: 'uppercase' as const,
  },
  recapChip: {
    paddingHorizontal: 6,
    paddingVertical: 1.5,
    borderRadius: 999,
    backgroundColor: colors.violetSoft,
  },
  recapText: {
    fontFamily: font.semi,
    fontSize: 7.5,
    letterSpacing: 0.5,
    color: colors.violet,
    textTransform: 'uppercase' as const,
  },
  panelActions: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 6,
    marginTop: 6,
  },
  playBtn: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 5,
    paddingHorizontal: 13,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: colors.accent,
  },
  playBtnText: {
    fontFamily: font.semi,
    fontSize: 10.5,
    color: colors.onAccent,
    letterSpacing: 0.3,
  },
  dlBtn: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    backgroundColor: colors.surfaceHi,
    borderWidth: 1,
    borderColor: colors.hairline,
  },
  dlBtnBusy: {
    backgroundColor: colors.accentSoft,
    borderColor: colors.accentBorder,
  },
  watchedBtn: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 5,
    alignSelf: 'flex-start' as const,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    backgroundColor: colors.surfaceHi,
    borderWidth: 1,
    borderColor: colors.hairline,
  },
  watchedBtnActive: {
    backgroundColor: colors.successSoft,
    borderColor: colors.successBorder,
  },
  watchedBtnText: {
    fontFamily: font.semi,
    fontSize: 10,
    color: colors.textDim,
  },
  watchedBtnTextActive: {
    color: colors.success,
  },
  legendRow: {
    flexDirection: 'row' as const,
    gap: 14,
    justifyContent: 'center' as const,
  },
  legendItem: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 5,
  },
  legendDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  legendText: {
    fontFamily: font.medium,
    fontSize: 9,
    color: colors.textFaint,
    letterSpacing: 0.4,
  },
  noteCard: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 9,
    backgroundColor: colors.surface,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.hairline,
    padding: 14,
  },
  noteText: {
    flex: 1,
    fontFamily: font.regular,
    fontSize: 11.5,
    lineHeight: 16,
    color: colors.textDim,
  },
  retry: {
    paddingHorizontal: 13,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: colors.accent,
  },
  retryText: {
    fontFamily: font.semi,
    fontSize: 10.5,
    color: colors.onAccent,
  },
  skelHead: {
    height: 28,
    width: '55%',
  },
  skelBar: {
    height: 4,
  },
  skelToolbar: {
    height: 30,
  },
  skelPager: {
    height: 32,
  },
  skelPanel: {
    height: 126,
  },
});