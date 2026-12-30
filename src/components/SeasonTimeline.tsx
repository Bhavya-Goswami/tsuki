import { useEffect, useMemo, useRef } from 'react';
import { Pressable, ScrollView, Text, View, type ScrollViewInstance } from 'react-native';
import { Image } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';
import type { SeriesEntry } from '../api/types';
import { usePositions } from '../store/positions';
import { usePrefs, useThemedStyles } from '../store/prefs';
import { font, gutter, type Palette } from '../theme';
import { formatFormat, seasonLabel } from '../utils/text';

const CARD_WIDTH = 208;
const CARD_GAP = 12;

interface Props {
  malId: number;
  entries: SeriesEntry[];
  onOpen: (entry: SeriesEntry) => void;
}

export function SeasonTimeline({ malId, entries, onOpen }: Props) {
  const { colors, prefs } = usePrefs();
  const styles = useThemedStyles(makeStyles);
  const positions = usePositions();
  const scroller = useRef<ScrollViewInstance>(null);

  const progress = useMemo(() => {
    const bySeries = new Map<number, { percent: number; episode: number; at: number }>();
    for (const [key, value] of Object.entries(positions)) {
      const [id, ep] = key.split(':');
      const seriesId = Number(id);
      const ratio = value.duration > 0 ? Math.min(1, value.time / value.duration) : 0;
      const previous = bySeries.get(seriesId);
      if (!previous || value.at > previous.at) {
        bySeries.set(seriesId, { percent: Math.max(previous?.percent ?? 0, ratio), episode: Number(ep), at: value.at });
      }
    }
    return bySeries;
  }, [positions]);

  const focusIndex = useMemo(() => {
    let latest = -1;
    let latestAt = 0;
    entries.forEach((entry, index) => {
      const at = progress.get(entry.malId)?.at ?? 0;
      if (at > latestAt) {
        latest = index;
        latestAt = at;
      }
    });
    return latest >= 0 ? latest : Math.max(0, entries.findIndex((entry) => entry.malId === malId));
  }, [entries, malId, progress]);

  useEffect(() => {
    if (focusIndex <= 1) return;
    scroller.current?.scrollTo({
      x: Math.max(0, focusIndex * (CARD_WIDTH + CARD_GAP) - 24),
      animated: !prefs.reduceMotion,
    });
  }, [focusIndex, prefs.reduceMotion]);

  const previous = entries[focusIndex - 1];
  const next = entries[focusIndex + 1];

  return (
    <View style={styles.root}>
      <ScrollView
        ref={scroller}
        horizontal
        showsHorizontalScrollIndicator={false}
        decelerationRate="fast"
        contentContainerStyle={styles.row}
      >
        {entries.map((entry, index) => {
          const viewing = entry.malId === malId;
          const watching = index === focusIndex && !viewing;
          const watched = progress.get(entry.malId);
          const year = entry.seasonYear ?? entry.startDate?.year;
          const released = entry.season && year ? seasonLabel(entry.season, year) : year ? String(year) : 'Date unknown';
          const meta = [formatFormat(entry.format), entry.episodes ? `${entry.episodes} eps` : null].filter(Boolean).join(' · ');
          return (
            <Pressable
              key={entry.malId}
              accessibilityRole="button"
              accessibilityState={{ selected: viewing }}
              accessibilityLabel={`${entry.title}. ${released}${meta ? `, ${meta}` : ''}${watched ? `, watched through episode ${watched.episode}` : ''}`}
              onPress={() => onOpen(entry)}
              style={({ pressed }) => [styles.card, viewing && styles.cardViewing, pressed && { opacity: 0.78 }]}
            >
              <View style={styles.cardTop}>
                <Text style={[styles.index, viewing && styles.indexViewing]}>{String(index + 1).padStart(2, '0')}</Text>
                {viewing ? (
                  <View style={styles.badge}><Text style={styles.badgeText}>Viewing</Text></View>
                ) : watching ? (
                  <View style={styles.badge}><Text style={styles.badgeText}>Watching</Text></View>
                ) : null}
              </View>
              <View style={styles.cardBody}>
                {entry.poster ? (
                  <Image source={{ uri: entry.poster }} style={styles.poster} contentFit="cover" transition={180} />
                ) : (
                  <View style={[styles.poster, styles.posterFallback]}>
                    <Ionicons name="film-outline" size={18} color={colors.textFaint} />
                  </View>
                )}
                <View style={styles.info}>
                  <Text style={styles.year}>{released}</Text>
                  <Text style={styles.title} numberOfLines={3}>{entry.title}</Text>
                  {!!meta && <Text style={styles.meta} numberOfLines={1}>{meta}</Text>}
                </View>
              </View>
              {!!watched && (
                <View style={styles.progressRow}>
                  <View style={styles.progressTrack}>
                    <View style={[styles.progressFill, { width: `${Math.max(3, watched.percent * 100)}%` }]} />
                  </View>
                  <Text style={styles.progressText}>EP {watched.episode}</Text>
                </View>
              )}
            </Pressable>
          );
        })}
      </ScrollView>

      {(previous || next) && (
        <View style={styles.nav}>
          {previous ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Previous: ${previous.title}`}
              onPress={() => onOpen(previous)}
              style={({ pressed }) => [styles.navSide, pressed && { opacity: 0.7 }]}
            >
              <Ionicons name="chevron-back" size={15} color={colors.textDim} />
              <Text style={styles.navSideText}>Previous</Text>
            </Pressable>
          ) : <View style={styles.navSpacer} />}
          {next ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Up next: ${next.title}`}
              onPress={() => onOpen(next)}
              style={({ pressed }) => [styles.next, pressed && { opacity: 0.82 }]}
            >
              <View style={styles.nextCopy}>
                <Text style={styles.nextLabel}>UP NEXT</Text>
                <Text style={styles.nextTitle} numberOfLines={1}>{next.title}</Text>
              </View>
              <Ionicons name="arrow-forward" size={17} color={colors.accentHi} />
            </Pressable>
          ) : <View style={styles.navSpacer} />}
        </View>
      )}
    </View>
  );
}

const makeStyles = (colors: Palette) => ({
  root: {
    gap: 12,
  },
  row: {
    paddingHorizontal: gutter,
    gap: CARD_GAP,
  },
  card: {
    width: CARD_WIDTH,
    minHeight: 142,
    padding: 12,
    borderRadius: 17,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.hairline,
    gap: 10,
  },
  cardViewing: {
    backgroundColor: colors.accentSoft,
    borderColor: colors.accentBorder,
  },
  cardTop: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    justifyContent: 'space-between' as const,
    height: 16,
  },
  index: {
    fontFamily: font.displayBold,
    fontSize: 12,
    letterSpacing: 1,
    color: colors.textFaint,
  },
  indexViewing: {
    color: colors.accentHi,
  },
  badge: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 999,
    backgroundColor: colors.accent,
  },
  badgeText: {
    fontFamily: font.bold,
    fontSize: 8,
    letterSpacing: 0.7,
    color: colors.onAccent,
    textTransform: 'uppercase' as const,
  },
  cardBody: {
    flexDirection: 'row' as const,
    gap: 10,
  },
  poster: {
    width: 46,
    height: 66,
    borderRadius: 9,
    backgroundColor: colors.surfaceHi,
  },
  posterFallback: {
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
  },
  info: {
    flex: 1,
    gap: 3,
  },
  year: {
    fontFamily: font.semi,
    fontSize: 9,
    letterSpacing: 0.3,
    color: colors.textFaint,
  },
  title: {
    fontFamily: font.semi,
    fontSize: 12,
    lineHeight: 15.5,
    color: colors.text,
  },
  meta: {
    fontFamily: font.regular,
    fontSize: 9.5,
    color: colors.textFaint,
  },
  progressRow: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 7,
  },
  progressTrack: {
    flex: 1,
    height: 3,
    borderRadius: 999,
    overflow: 'hidden' as const,
    backgroundColor: colors.surfaceHi,
  },
  progressFill: {
    height: '100%',
    borderRadius: 999,
    backgroundColor: colors.accent,
  },
  progressText: {
    fontFamily: font.semi,
    fontSize: 8.5,
    color: colors.textFaint,
  },
  nav: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 9,
    paddingHorizontal: gutter,
  },
  navSide: {
    height: 42,
    paddingHorizontal: 12,
    borderRadius: 13,
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 3,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.hairline,
  },
  navSideText: {
    fontFamily: font.semi,
    fontSize: 11,
    color: colors.textDim,
  },
  navSpacer: {
    flex: 1,
  },
  next: {
    flex: 1,
    height: 42,
    paddingHorizontal: 13,
    borderRadius: 13,
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    justifyContent: 'space-between' as const,
    gap: 10,
    backgroundColor: colors.accentSoft,
    borderWidth: 1,
    borderColor: colors.accentBorder,
  },
  nextCopy: {
    flex: 1,
    gap: 1,
  },
  nextLabel: {
    fontFamily: font.bold,
    fontSize: 8,
    letterSpacing: 1,
    color: colors.accentHi,
  },
  nextTitle: {
    fontFamily: font.semi,
    fontSize: 11.5,
    color: colors.text,
  },
});
