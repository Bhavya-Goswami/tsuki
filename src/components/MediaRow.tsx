import { memo, useCallback } from 'react';
import { FlatList, Text, View } from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';
import type { Anime } from '../api/types';
import type { HomeRow } from '../hooks/useHomeFeed';
import { font, gutter, type Palette } from '../theme';
import { CARD_SCALE, usePrefs, useThemedStyles } from '../store/prefs';
import { AnimeCard } from './AnimeCard';
import { WideCard } from './WideCard';

interface Props {
  row: HomeRow;
  index: number;
  onPressItem: (item: Anime) => void;
}

export const MediaRow = memo(function MediaRow({ row, index, onPressItem }: Props) {
  const { prefs } = usePrefs();
  const styles = useThemedStyles(makeStyles);
  const ranked = row.variant === 'ranked';
  const wide = row.variant === 'wide';
  const cardScale = CARD_SCALE[prefs.cardSize];
  const cardW = (wide ? 300 : ranked ? 112 : 124) * cardScale;
  const gap = 12;
  const itemW = ranked ? cardW + 44 : cardW;
  const step = itemW + gap;

  const renderItem = useCallback(
    ({ item, index: i }: { item: Anime; index: number }) =>
      wide ? (
        <WideCard item={item} width={cardW} onPress={onPressItem} />
      ) : (
        <View style={{ width: itemW, flexDirection: 'row', alignItems: 'flex-end' }}>
          {ranked && (
            <Text style={[styles.rank, i < 3 && styles.rankTop]} numberOfLines={1}>
              {i + 1}
            </Text>
          )}
          <AnimeCard item={item} width={cardW} showScore={row.variant === 'score'} onPress={onPressItem} />
        </View>
      ),
    [wide, ranked, cardW, itemW, onPressItem, row.variant, styles]
  );

  return (
    <Animated.View entering={prefs.reduceMotion ? undefined : FadeInDown.delay(Math.min(index, 3) * 70).duration(420).springify().damping(20)}>
      <View style={styles.header}>
        <Text style={styles.title}>{row.title}</Text>
        {!!row.tag && (
          <View style={styles.tag}>
            <Text style={styles.tagText}>{row.tag}</Text>
          </View>
        )}
      </View>
      <FlatList
        horizontal
        data={row.items}
        keyExtractor={keyExtractor}
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.list}
        snapToInterval={step}
        snapToAlignment="start"
        decelerationRate="fast"
        initialNumToRender={4}
        maxToRenderPerBatch={4}
        updateCellsBatchingPeriod={60}
        windowSize={5}
        removeClippedSubviews
        getItemLayout={(_, i) => ({ length: step, offset: step * i, index: i })}
        renderItem={renderItem}
      />
    </Animated.View>
  );
});

const keyExtractor = (item: Anime) => String(item.malId);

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
    backgroundColor: colors.accentSoft,
  },
  tagText: {
    fontFamily: font.semi,
    fontSize: 9.5,
    letterSpacing: 0.8,
    color: colors.accentHi,
    textTransform: 'uppercase' as const,
  },
  list: {
    paddingHorizontal: gutter,
    gap: 12,
  },
  rank: {
    width: 52,
    marginRight: -8,
    marginBottom: 34,
    fontFamily: font.displayBlack,
    fontSize: 64,
    lineHeight: 70,
    color: colors.surfaceHi,
    textAlign: 'center' as const,
  },
  rankTop: {
    color: `${colors.accent}52`,
  },
});