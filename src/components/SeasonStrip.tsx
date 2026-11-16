import { Text, View } from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { Ionicons } from '@expo/vector-icons';
import { font, gutter, type Palette } from '../theme';
import { usePrefs, useThemedStyles } from '../store/prefs';
import { PulseDot } from './StatusChip';

interface Props {
  season: string;
  total: number;
  airing: number;
  avgScore: string | null;
}

function StatTile({
  icon,
  value,
  label,
  tint,
  live,
  index,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  value: string;
  label: string;
  tint: string;
  live?: boolean;
  index: number;
}) {
  const { prefs } = usePrefs();
  const styles = useThemedStyles(makeStyles);
  return (
    <Animated.View
      entering={prefs.reduceMotion ? undefined : FadeInDown.delay(160 + index * 90).duration(520).springify().damping(18)}
      style={styles.tile}
    >
      <View style={[styles.iconWrap, { backgroundColor: `${tint}1F`, borderColor: `${tint}38` }]}>
        {live ? <PulseDot color={tint} size={7} /> : <Ionicons name={icon} size={13} color={tint} />}
      </View>
      <Text style={styles.value}>{value}</Text>
      <Text style={styles.label}>{label}</Text>
    </Animated.View>
  );
}

/** Season-at-a-glance stat tiles shown under the hero. */
export function SeasonStrip({ season, total, airing, avgScore }: Props) {
  const { colors } = usePrefs();
  const styles = useThemedStyles(makeStyles);
  return (
    <View style={styles.wrap}>
      <View style={styles.seasonRow}>
        <View style={styles.seasonDash} />
        <Text style={styles.seasonText}>{season}</Text>
      </View>
      <View style={styles.row}>
        <StatTile icon="grid" value={String(total)} label="Titles" tint={colors.accentHi} index={0} />
        <StatTile icon="radio" value={String(airing)} label="Airing now" tint={colors.success} live index={1} />
        <StatTile icon="star" value={avgScore ?? '—'} label="Avg score" tint={colors.gold} index={2} />
      </View>
    </View>
  );
}

const makeStyles = (colors: Palette) => ({
  wrap: {
    paddingHorizontal: gutter,
    gap: 12,
  },
  seasonRow: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 8,
  },
  seasonDash: {
    width: 22,
    height: 3,
    borderRadius: 2,
    backgroundColor: colors.accent,
  },
  seasonText: {
    fontFamily: font.semi,
    fontSize: 10.5,
    letterSpacing: 2.2,
    color: colors.textDim,
    textTransform: 'uppercase' as const,
  },
  row: {
    flexDirection: 'row' as const,
    gap: 10,
  },
  tile: {
    flex: 1,
    backgroundColor: colors.surface,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.hairline,
    padding: 12,
    gap: 5,
  },
  iconWrap: {
    width: 26,
    height: 26,
    borderRadius: 13,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    borderWidth: 1,
    marginBottom: 3,
  },
  value: {
    fontFamily: font.displayBold,
    fontSize: 18,
    color: colors.text,
    letterSpacing: -0.3,
  },
  label: {
    fontFamily: font.medium,
    fontSize: 9.5,
    letterSpacing: 0.6,
    color: colors.textFaint,
    textTransform: 'uppercase' as const,
  },
});