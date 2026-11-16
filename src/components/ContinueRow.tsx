import { memo, useCallback } from 'react';
import { FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useContinueWatching, type ContinueItem } from '../store/positions';
import { useDownloads } from '../store/downloads';
import { font, gutter, type Palette } from '../theme';
import { usePrefs, useThemedStyles } from '../store/prefs';
import { haptic } from '../utils/haptics';
import { MoonMark } from './MoonMark';

const CARD_W = 272;
const GAP = 12;
const STEP = CARD_W + GAP;

function leftLabel(time: number, duration: number) {
  if (duration <= 0) return 'In progress';
  const mins = Math.max(1, Math.round((duration - time) / 60));
  return `${mins} min left`;
}

const ContinueCard = memo(function ContinueCard({
  item,
  offline,
  onPress,
}: {
  item: ContinueItem;
  offline: boolean;
  onPress: (item: ContinueItem, offline: boolean) => void;
}) {
  const { colors } = usePrefs();
  const styles = useThemedStyles(makeStyles);
  const pct = item.duration > 0 ? Math.min(1, item.time / item.duration) : 0;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Resume ${item.title ?? 'episode'} episode ${item.episode}`}
      style={({ pressed }) => [styles.card, pressed && { opacity: 0.88, transform: [{ scale: 0.985 }] }]}
      onPress={() => {
        haptic('select');
        onPress(item, offline);
      }}
    >
      <View style={styles.thumb}>
        {item.poster ? (
          <Image
            source={{ uri: item.poster }}
            style={StyleSheet.absoluteFill}
            contentFit="cover"
            transition={220}
            cachePolicy="memory-disk"
            recyclingKey={`continue-${item.malId}`}
          />
        ) : (
          <View style={styles.thumbFallback}>
            <MoonMark size={18} dim />
          </View>
        )}
        <View style={styles.thumbPlay} pointerEvents="none">
          <Ionicons name="play" size={11} color={colors.white} />
        </View>
      </View>
      <View style={styles.info}>
        <Text style={styles.cardTitle} numberOfLines={1}>{item.title ?? `Episode ${item.episode}`}</Text>
        <View style={styles.metaRow}>
          <Text style={styles.ep}>EP {item.episode}</Text>
          <View style={styles.dot} />
          <Text style={styles.left} numberOfLines={1}>{leftLabel(item.time, item.duration)}</Text>
          {offline && (
            <View style={styles.offlineTag}>
              <Ionicons name="download" size={8} color={colors.success} />
            </View>
          )}
        </View>
        <View style={styles.track}>
          <LinearGradient
            colors={[colors.violet, colors.accent]}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 0 }}
            style={[styles.fill, { width: `${Math.max(3, pct * 100)}%` }]}
          />
        </View>
      </View>
      <View style={styles.chev}>
        <Ionicons name="play-circle" size={26} color={colors.accentHi} />
      </View>
    </Pressable>
  );
});

/** Resume rail — appears only once something has actually been watched. */
export function ContinueRow() {
  const items = useContinueWatching(10);
  const { get } = useDownloads();
  const { prefs } = usePrefs();
  const styles = useThemedStyles(makeStyles);
  const router = useRouter();

  const open = useCallback(
    (item: ContinueItem, offline: boolean) => {
      router.push({
        pathname: '/watch/[malId]/[ep]',
        params: { malId: String(item.malId), ep: String(item.episode), offline: offline ? '1' : '0' },
      });
    },
    [router]
  );

  const renderItem = useCallback(
    ({ item }: { item: ContinueItem }) => (
      <ContinueCard item={item} offline={get(item.malId, item.episode)?.status === 'done'} onPress={open} />
    ),
    [get, open]
  );

  if (!items.length) return null;

  return (
    <Animated.View entering={prefs.reduceMotion ? undefined : FadeInDown.duration(420).springify().damping(20)}>
      <View style={styles.header}>
        <Text style={styles.title}>Continue Watching</Text>
        <View style={styles.tag}>
          <Text style={styles.tagText}>Resume</Text>
        </View>
      </View>
      <FlatList
        horizontal
        data={items}
        keyExtractor={keyExtractor}
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.list}
        snapToInterval={STEP}
        snapToAlignment="start"
        decelerationRate="fast"
        initialNumToRender={3}
        windowSize={3}
        removeClippedSubviews
        getItemLayout={(_, i) => ({ length: STEP, offset: STEP * i, index: i })}
        renderItem={renderItem}
      />
    </Animated.View>
  );
}

const keyExtractor = (item: ContinueItem) => `${item.malId}-${item.episode}`;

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
  list: {
    paddingHorizontal: gutter,
    gap: GAP,
  },
  card: {
    width: CARD_W,
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 11,
    padding: 10,
    borderRadius: 16,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.hairline,
  },
  thumb: {
    width: 46,
    height: 66,
    borderRadius: 9,
    overflow: 'hidden' as const,
    backgroundColor: colors.surfaceHi,
  },
  thumbFallback: {
    flex: 1,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
  },
  thumbPlay: {
    position: 'absolute' as const,
    left: 4,
    bottom: 4,
    width: 18,
    height: 18,
    borderRadius: 9,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    backgroundColor: 'rgba(5,5,10,0.7)',
  },
  info: {
    flex: 1,
    gap: 6,
  },
  cardTitle: {
    fontFamily: font.semi,
    fontSize: 12.5,
    color: colors.text,
    letterSpacing: 0.1,
  },
  metaRow: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 6,
  },
  ep: {
    fontFamily: font.semi,
    fontSize: 9.5,
    letterSpacing: 0.7,
    color: colors.accentHi,
  },
  dot: {
    width: 3,
    height: 3,
    borderRadius: 2,
    backgroundColor: colors.textFaint,
  },
  left: {
    flex: 1,
    fontFamily: font.regular,
    fontSize: 10,
    color: colors.textFaint,
  },
  offlineTag: {
    width: 15,
    height: 15,
    borderRadius: 8,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    backgroundColor: colors.successSoft,
  },
  track: {
    height: 3,
    borderRadius: 2,
    overflow: 'hidden' as const,
    backgroundColor: colors.surfaceHi,
  },
  fill: {
    height: '100%',
    borderRadius: 2,
  },
  chev: {
    paddingRight: 2,
  },
});