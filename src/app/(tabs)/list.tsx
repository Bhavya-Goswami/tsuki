import { useCallback, useRef } from 'react';
import { FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { Image } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';
import { useRouter, useScrollToTop } from 'expo-router';
import type { Anime } from '../../api/types';
import { useMyList } from '../../store/mylist';
import { rememberAnime } from '../../store/detailCache';
import { font, gutter, type Palette } from '../../theme';
import { usePrefs, useThemedStyles } from '../../store/prefs';
import { haptic } from '../../utils/haptics';
import { formatFormat, formatScore } from '../../utils/text';
import { ScreenHeader } from '../../components/ScreenHeader';
import { MoonMark } from '../../components/MoonMark';
import { StatusChip } from '../../components/StatusChip';

function ListRow({
  item,
  index,
  onPress,
  onRemove,
}: {
  item: Anime;
  index: number;
  onPress: (item: Anime) => void;
  onRemove: (item: Anime) => void;
}) {
  const { colors, prefs } = usePrefs();
  const styles = useThemedStyles(makeStyles);
  const score = formatScore(item.score);
  const meta = [formatFormat(item.format), item.episodes ? `${item.episodes} eps` : null]
    .filter(Boolean)
    .join(' · ');

  return (
    <Animated.View entering={prefs.reduceMotion ? undefined : FadeInDown.delay(Math.min(index, 8) * 60).duration(480).springify().damping(18)}>
      <View style={styles.row}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={item.title}
          android_ripple={{ color: colors.surfaceHi }}
          style={({ pressed }) => [styles.rowMain, pressed && { opacity: 0.85 }]}
          onPress={() => onPress(item)}
        >
          <View style={styles.poster}>
            {item.poster ? (
              <Image
                source={{ uri: item.poster }}
                style={StyleSheet.absoluteFill}
                contentFit="cover"
                transition={250}
                cachePolicy="memory-disk"
                recyclingKey={`list-${item.malId}`}
              />
            ) : (
              <View style={styles.posterFallback}>
                <MoonMark size={20} dim />
              </View>
            )}
          </View>
          <View style={styles.info}>
            <Text style={styles.rowTitle} numberOfLines={2}>{item.title}</Text>
            {!!meta && <Text style={styles.rowMeta} numberOfLines={1}>{meta}</Text>}
            <View style={styles.rowTags}>
              <StatusChip status={item.status} small />
              {score && (
                <View style={styles.scoreTag}>
                  <Ionicons name="star" size={9} color={colors.gold} />
                  <Text style={styles.scoreText}>{score}</Text>
                </View>
              )}
            </View>
          </View>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Remove ${item.title} from My List`}
          hitSlop={10}
          style={({ pressed }) => [styles.removeBtn, pressed && { opacity: 0.7 }]}
          onPress={() => {
            haptic('light');
            onRemove(item);
          }}
        >
          <Ionicons name="bookmark" size={17} color={colors.accentHi} />
        </Pressable>
      </View>
    </Animated.View>
  );
}

export default function MyListScreen() {
  const { items, loaded, toggle } = useMyList();
  const { colors } = usePrefs();
  const styles = useThemedStyles(makeStyles);
  const router = useRouter();
  const listRef = useRef<FlatList<Anime>>(null);
  useScrollToTop(listRef);
  const openDetail = useCallback((a: Anime) => {
    rememberAnime(a);
    router.push({ pathname: '/anime/[id]', params: { id: String(a.malId) } });
  }, [router]);

  return (
    <View style={styles.root}>
      <ScreenHeader
        title="My List"
        right={
          loaded && items.length > 0 ? (
            <View style={styles.countChip}>
              <Text style={styles.countText}>{items.length}</Text>
            </View>
          ) : undefined
        }
      />
      {loaded && items.length === 0 ? (
        <View style={styles.center}>
          <View style={styles.emptyIcon}>
            <Ionicons name="bookmark-outline" size={30} color={colors.textFaint} />
          </View>
          <Text style={styles.centerTitle}>Nothing saved yet</Text>
          <Text style={styles.centerBody}>
            Tap the + on any title and it will live here, ready for later.
          </Text>
        </View>
      ) : (
        <FlatList
          ref={listRef}
          data={items}
          keyExtractor={(item) => String(item.malId)}
          showsVerticalScrollIndicator={false}
          contentContainerStyle={styles.list}
          renderItem={({ item, index }) => (
            <ListRow item={item} index={index} onPress={openDetail} onRemove={toggle} />
          )}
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
  countChip: {
    minWidth: 30,
    height: 26,
    paddingHorizontal: 9,
    borderRadius: 999,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    backgroundColor: colors.accentSoft,
  },
  countText: {
    fontFamily: font.semi,
    fontVariant: ['tabular-nums' as const],
    fontSize: 12,
    color: colors.accentHi,
  },
  center: {
    flex: 1,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    paddingHorizontal: 44,
    gap: 11,
    paddingBottom: 90,
  },
  emptyIcon: {
    width: 76,
    height: 76,
    borderRadius: 38,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.hairline,
    marginBottom: 6,
  },
  centerTitle: {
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
  list: {
    paddingHorizontal: gutter,
    gap: 12,
    paddingBottom: 130,
  },
  row: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 10,
    backgroundColor: colors.surface,
    borderRadius: 16,
    overflow: 'hidden' as const,
    borderWidth: 1,
    borderColor: colors.hairline,
    padding: 12,
  },
  rowMain: {
    flex: 1,
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 13,
  },
  poster: {
    width: 56,
    height: 82,
    borderRadius: 10,
    overflow: 'hidden' as const,
    backgroundColor: colors.surfaceHi,
  },
  posterFallback: {
    flex: 1,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
  },
  info: {
    flex: 1,
    gap: 4,
  },
  rowTitle: {
    fontFamily: font.semi,
    fontSize: 13.5,
    lineHeight: 18,
    color: colors.text,
    letterSpacing: 0.1,
  },
  rowMeta: {
    fontFamily: font.regular,
    fontSize: 10.5,
    color: colors.textFaint,
  },
  rowTags: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 6,
    marginTop: 3,
  },
  scoreTag: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 3,
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: 999,
    backgroundColor: colors.goldSoft,
    borderWidth: 1,
    borderColor: colors.goldBorder,
  },
  scoreText: {
    fontFamily: font.semi,
    fontSize: 9.5,
    color: colors.gold,
  },
  removeBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    backgroundColor: colors.accentSoft,
  },
});