import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Image } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';
import type { AnimeInfo, Character, NamedLink, Recommendation, Themes } from '../api/types';
import { font, radius, type Palette } from '../theme';
import { usePrefs, useThemedStyles } from '../store/prefs';
import { openUrl } from '../utils/link';
import { Shimmer } from './Skeleton';

function compact(n: number): string {
  if (n >= 1e6) return `${(n / 1e6).toFixed(1)}M`;
  if (n >= 1e3) return `${Math.round(n / 1e3)}K`;
  return String(n);
}

function flipName(name: string): string {
  const i = name.indexOf(', ');
  return i > 0 ? `${name.slice(i + 2)} ${name.slice(0, i)}` : name;
}

export function DetailsGrid({ info }: { info: AnimeInfo }) {
  const { colors } = usePrefs();
  const styles = useThemedStyles(makeStyles);
  const cells: { label: string; value: string }[] = [];
  if (info.titleJapanese) cells.push({ label: 'Japanese', value: info.titleJapanese });
  if (info.type) cells.push({ label: 'Format', value: info.type });
  if (info.episodes) cells.push({ label: 'Episodes', value: String(info.episodes) });
  if (info.status) cells.push({ label: 'Status', value: info.status });
  if (info.aired) cells.push({ label: 'Aired', value: info.aired });
  if (info.premiered) cells.push({ label: 'Premiered', value: info.premiered });
  if (info.duration) cells.push({ label: 'Duration', value: info.duration });
  if (info.source) cells.push({ label: 'Source', value: info.source });
  if (info.rating) cells.push({ label: 'Rating', value: info.rating });
  if (info.score) cells.push({ label: 'MAL score', value: `${info.score.toFixed(2)}${info.scoredBy ? ` · ${compact(info.scoredBy)} votes` : ''}` });
  if (info.rank) cells.push({ label: 'Rank', value: `#${info.rank}` });
  if (info.popularity) cells.push({ label: 'Popularity', value: `#${info.popularity}` });
  if (info.members) cells.push({ label: 'Members', value: compact(info.members) });
  if (!cells.length && !info.studios?.length) return null;
  return (
    <View style={styles.panel}>
      <View style={styles.grid}>
        {cells.map((c) => (
          <View key={c.label} style={styles.cell}>
            <Text style={styles.cellLabel}>{c.label}</Text>
            <Text style={styles.cellValue}>{c.value}</Text>
          </View>
        ))}
      </View>
      {!!info.studios?.length && (
        <View style={styles.studios}>
          {info.studios.map((s) => (
            <View key={s} style={styles.studioChip}>
              <Ionicons name="business-outline" size={10} color={colors.info} />
              <Text style={styles.studioText}>{s}</Text>
            </View>
          ))}
        </View>
      )}
    </View>
  );
}

export function CharactersRow({ characters }: { characters: Character[] }) {
  const styles = useThemedStyles(makeStyles);
  const people = characters.filter((c) => c.name && c.image).slice(0, 20);
  if (!people.length) return null;
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.hRow}>
      {people.map((c) => {
        const va = (c.voiceActors ?? []).find((v) => v.language === 'Japanese') ?? c.voiceActors?.[0];
        return (
          <View key={c.characterId} style={styles.charCard}>
            <View style={styles.charImage}>
              <Image source={{ uri: c.image ?? undefined }} style={StyleSheet.absoluteFill} contentFit="cover" transition={250} cachePolicy="memory-disk" recyclingKey={`char-${c.characterId}`} />
              <View style={styles.charBorder} pointerEvents="none" />
            </View>
            <Text style={styles.charName} numberOfLines={2}>{flipName(c.name ?? '')}</Text>
            {!!c.role && (
              <View style={[styles.roleChip, c.role === 'Main' && styles.roleChipMain]}>
                <Text style={[styles.roleText, c.role === 'Main' && styles.roleTextMain]}>{c.role}</Text>
              </View>
            )}
            {!!va?.name && <Text style={styles.vaName} numberOfLines={1}>{flipName(va.name)}</Text>}
          </View>
        );
      })}
    </ScrollView>
  );
}

export function ThemesList({ themes }: { themes: Themes }) {
  const { colors } = usePrefs();
  const styles = useThemedStyles(makeStyles);
  const [expanded, setExpanded] = useState(false);
  const groups = [
    { label: 'Openings', prefix: 'OP', items: themes.opening ?? [], tint: colors.violet, soft: colors.violetSoft },
    { label: 'Endings', prefix: 'ED', items: themes.ending ?? [], tint: colors.info, soft: colors.infoSoft },
  ].filter((g) => g.items.length);
  if (!groups.length) return null;
  const hiddenCount = groups.reduce((n, g) => n + Math.max(0, g.items.length - 4), 0);
  const totalThemes = groups.reduce((n, g) => n + g.items.length, 0);
  return (
    <View style={styles.themeGroups}>
      {groups.map((g) => (
        <View key={g.label} style={styles.themeGroup}>
          <Text style={styles.groupLabel}>{g.label}</Text>
          {(expanded ? g.items : g.items.slice(0, 4)).map((t, i) => (
            <View key={`${g.prefix}-${i}`} style={styles.themeRow}>
              <View style={[styles.themeBadge, { backgroundColor: g.soft }]}>
                <Text style={[styles.themeBadgeText, { color: g.tint }]}>{g.prefix}{i + 1}</Text>
              </View>
              <View style={styles.themeInfo}>
                <Text style={styles.themeTitle} numberOfLines={1}>{t.title ?? 'Unknown theme'}</Text>
                <Text style={styles.themeArtist} numberOfLines={1}>
                  {t.artist ?? ''}{t.episodes ? `  ·  EP ${t.episodes}` : ''}
                </Text>
              </View>
              {!!t.spotifyUrl && (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`Listen to ${t.title ?? 'theme'} on Spotify`}
                  hitSlop={6}
                  style={({ pressed }) => [styles.spotifyBtn, pressed && { opacity: 0.6 }]}
                  onPress={() => openUrl(t.spotifyUrl as string)}
                >
                  <Ionicons name="musical-notes" size={13} color={colors.success} />
                </Pressable>
              )}
            </View>
          ))}
        </View>
      ))}
      {hiddenCount > 0 && (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={expanded ? 'Show fewer themes' : 'Show all themes'}
          style={({ pressed }) => [styles.themeExpand, pressed && { opacity: 0.7 }]}
          onPress={() => setExpanded((v) => !v)}
        >
          <Text style={styles.themeExpandText}>{expanded ? 'Show less' : `Show all ${totalThemes} themes`}</Text>
          <Ionicons name={expanded ? 'chevron-up' : 'chevron-down'} size={11} color={colors.accentHi} />
        </Pressable>
      )}
    </View>
  );
}

export function RecommendationsRow({
  recs,
  onOpen,
}: {
  recs: Recommendation[];
  onOpen: (r: Recommendation) => void;
}) {
  const { colors } = usePrefs();
  const styles = useThemedStyles(makeStyles);
  const items = recs.filter((r) => r.title && r.image).slice(0, 12);
  if (!items.length) return null;
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.hRow}>
      {items.map((r) => (
        <Pressable
          key={r.animeId}
          accessibilityRole="button"
          accessibilityLabel={r.title ?? undefined}
          style={({ pressed }) => [styles.recCard, pressed && { opacity: 0.85, transform: [{ scale: 0.97 }] }]}
          onPress={() => onOpen(r)}
        >
          <View style={styles.recCover}>
            <Image source={{ uri: r.image ?? undefined }} style={StyleSheet.absoluteFill} contentFit="cover" transition={250} cachePolicy="memory-disk" recyclingKey={`rec-${r.animeId}`} />
            {!!r.votes && (
              <View style={styles.recVotes}>
                <Ionicons name="arrow-up" size={9} color={colors.success} />
                <Text style={styles.recVotesText}>{r.votes}</Text>
              </View>
            )}
            <View style={styles.charBorder} pointerEvents="none" />
          </View>
          <Text style={styles.recTitle} numberOfLines={1}>{r.title}</Text>
        </Pressable>
      ))}
    </ScrollView>
  );
}

export function LinksRow({
  streaming,
  external,
  platforms,
}: {
  streaming: NamedLink[];
  external: NamedLink[];
  platforms: NamedLink[];
}) {
  const { colors } = usePrefs();
  const styles = useThemedStyles(makeStyles);
  const seen = new Set<string>();
  const watchLinks = [...streaming, ...platforms].filter((l) => {
    if (!l.name || !l.url || seen.has(l.name)) return false;
    seen.add(l.name);
    return true;
  });
  const extLinks = external.filter((l) => l.name && l.url).slice(0, 8);
  if (!watchLinks.length && !extLinks.length) return null;
  return (
    <View style={styles.linkGroups}>
      {!!watchLinks.length && (
        <View style={styles.linkGroup}>
          <Text style={styles.groupLabel}>Where to watch</Text>
          <View style={styles.linkChips}>
            {watchLinks.map((l) => (
              <Pressable
                key={`w-${l.name}`}
                accessibilityRole="button"
                accessibilityLabel={`Watch on ${l.name}`}
                style={({ pressed }) => [styles.linkChip, styles.linkChipStream, pressed && { opacity: 0.7 }]}
                onPress={() => openUrl(l.url as string)}
              >
                <Ionicons name="play-circle" size={12} color={colors.success} />
                <Text style={styles.linkChipTextStream}>{l.name}</Text>
              </Pressable>
            ))}
          </View>
        </View>
      )}
      {!!extLinks.length && (
        <View style={styles.linkGroup}>
          <Text style={styles.groupLabel}>More links</Text>
          <View style={styles.linkChips}>
            {extLinks.map((l, i) => (
              <Pressable
                key={`e-${i}`}
                accessibilityRole="button"
                accessibilityLabel={`Open ${l.name}`}
                style={({ pressed }) => [styles.linkChip, pressed && { opacity: 0.7 }]}
                onPress={() => openUrl(l.url as string)}
              >
                <Ionicons name="globe-outline" size={12} color={colors.info} />
                <Text style={styles.linkChipText}>{l.name}</Text>
                <Ionicons name="open-outline" size={9} color={colors.textFaint} />
              </Pressable>
            ))}
          </View>
        </View>
      )}
    </View>
  );
}

export function DetailsSkeleton() {
  const styles = useThemedStyles(makeStyles);
  return (
    <View style={styles.panel}>
      <View style={styles.grid}>
        {Array.from({ length: 14 }, (_, i) => (
          <View key={i} style={styles.skelCell}>
            <Shimmer style={styles.skelLabel} borderRadius={4} />
            <Shimmer style={styles.skelValue} borderRadius={5} />
          </View>
        ))}
      </View>
      <Shimmer style={styles.skelStudio} borderRadius={999} />
    </View>
  );
}

export function CharactersSkeleton() {
  const styles = useThemedStyles(makeStyles);
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.hRow}>
      {[0, 1, 2, 3, 4].map((i) => (
        <View key={i} style={styles.charCard}>
          <Shimmer style={styles.charImage} borderRadius={radius.card} />
          <Shimmer style={styles.skelCharName} borderRadius={4} />
          <Shimmer style={styles.skelCharVa} borderRadius={4} />
        </View>
      ))}
    </ScrollView>
  );
}

export function ThemesSkeleton() {
  const styles = useThemedStyles(makeStyles);
  return (
    <View style={styles.themeGroups}>
      {[0, 1, 2].map((i) => (
        <Shimmer key={i} style={styles.skelThemeRow} borderRadius={12} />
      ))}
    </View>
  );
}

export function RecsSkeleton() {
  const styles = useThemedStyles(makeStyles);
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.hRow}>
      {[0, 1, 2, 3].map((i) => (
        <View key={i} style={styles.recCard}>
          <Shimmer style={styles.recCover} borderRadius={radius.card} />
          <Shimmer style={styles.skelRecTitle} borderRadius={4} />
        </View>
      ))}
    </ScrollView>
  );
}

export function LinksSkeleton() {
  const styles = useThemedStyles(makeStyles);
  return (
    <View style={styles.linkChips}>
      {[72, 96, 84, 110, 68].map((w, i) => (
        <Shimmer key={i} style={{ width: w, height: 32 }} borderRadius={999} />
      ))}
    </View>
  );
}

const makeStyles = (colors: Palette) => ({
  panel: {
    backgroundColor: colors.surface,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: colors.hairline,
    padding: 14,
  },
  grid: {
    flexDirection: 'row' as const,
    flexWrap: 'wrap' as const,
  },
  cell: {
    width: '50%',
    paddingVertical: 9,
    paddingRight: 12,
    borderBottomWidth: 1,
    borderBottomColor: colors.hairline,
    gap: 3,
  },
  cellLabel: {
    fontFamily: font.medium,
    fontSize: 8.5,
    letterSpacing: 0.8,
    textTransform: 'uppercase' as const,
    color: colors.textFaint,
  },
  cellValue: {
    fontFamily: font.semi,
    fontSize: 12,
    lineHeight: 16,
    color: colors.text,
  },
  studios: {
    flexDirection: 'row' as const,
    flexWrap: 'wrap' as const,
    gap: 7,
    marginTop: 13,
  },
  studioChip: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 5,
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: colors.infoSoft,
    borderWidth: 1,
    borderColor: colors.infoBorder,
  },
  studioText: {
    fontFamily: font.medium,
    fontSize: 10.5,
    color: colors.info,
  },
  hRow: {
    gap: 12,
    paddingHorizontal: 20,
  },
  charCard: {
    width: 104,
    gap: 5,
  },
  charImage: {
    width: 104,
    height: 132,
    borderRadius: radius.card,
    overflow: 'hidden' as const,
    backgroundColor: colors.surface,
  },
  charBorder: {
    ...StyleSheet.absoluteFill,
    borderRadius: radius.card,
    borderWidth: 1,
    borderColor: colors.hairline,
  },
  charName: {
    fontFamily: font.semi,
    fontSize: 11,
    lineHeight: 14.5,
    color: colors.text,
    marginTop: 2,
  },
  roleChip: {
    alignSelf: 'flex-start' as const,
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 999,
    backgroundColor: colors.surfaceHi,
  },
  roleChipMain: {
    backgroundColor: colors.accentSoft,
  },
  roleText: {
    fontFamily: font.semi,
    fontSize: 8,
    letterSpacing: 0.6,
    textTransform: 'uppercase' as const,
    color: colors.textFaint,
  },
  roleTextMain: {
    color: colors.accentHi,
  },
  vaName: {
    fontFamily: font.regular,
    fontSize: 9.5,
    color: colors.textFaint,
  },
  themeGroups: {
    gap: 16,
  },
  themeGroup: {
    gap: 8,
  },
  groupLabel: {
    fontFamily: font.semi,
    fontSize: 10,
    letterSpacing: 1.4,
    textTransform: 'uppercase' as const,
    color: colors.textFaint,
    marginBottom: 2,
  },
  themeRow: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 10,
    backgroundColor: colors.surface,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.hairline,
    padding: 10,
  },
  themeBadge: {
    width: 34,
    height: 26,
    borderRadius: 8,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
  },
  themeBadgeText: {
    fontFamily: font.display,
    fontSize: 10,
  },
  themeInfo: {
    flex: 1,
    gap: 2,
  },
  themeTitle: {
    fontFamily: font.semi,
    fontSize: 11.5,
    color: colors.text,
  },
  themeArtist: {
    fontFamily: font.regular,
    fontSize: 9.5,
    color: colors.textFaint,
  },
  spotifyBtn: {
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    backgroundColor: colors.successSoft,
    borderWidth: 1,
    borderColor: colors.successBorder,
  },
  recCard: {
    width: 124,
  },
  recCover: {
    width: 124,
    height: 180,
    borderRadius: radius.card,
    overflow: 'hidden' as const,
    backgroundColor: colors.surface,
  },
  // Vote chip sits over cover art — stays dark in every theme.
  recVotes: {
    position: 'absolute' as const,
    bottom: 7,
    left: 7,
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 3,
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: 999,
    overflow: 'hidden' as const,
    backgroundColor: 'rgba(5,5,10,0.55)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.14)',
  },
  recVotesText: {
    fontFamily: font.semi,
    fontSize: 9,
    color: colors.white,
  },
  recTitle: {
    marginTop: 8,
    fontFamily: font.medium,
    fontSize: 12,
    color: colors.textDim,
  },
  linkGroups: {
    gap: 16,
  },
  linkGroup: {
    gap: 9,
  },
  linkChips: {
    flexDirection: 'row' as const,
    flexWrap: 'wrap' as const,
    gap: 8,
  },
  linkChip: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 7.5,
    borderRadius: 999,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.hairline,
  },
  linkChipStream: {
    backgroundColor: colors.successSoft,
    borderColor: colors.successBorder,
  },
  linkChipText: {
    fontFamily: font.medium,
    fontSize: 11,
    color: colors.textDim,
  },
  linkChipTextStream: {
    fontFamily: font.semi,
    fontSize: 11,
    color: colors.success,
  },
  skelCell: {
    width: '50%',
    paddingVertical: 9,
    paddingRight: 12,
    gap: 6,
  },
  skelLabel: {
    height: 8,
    width: '45%',
  },
  skelValue: {
    height: 13,
    width: '80%',
  },
  skelCharName: {
    height: 11,
    width: '85%',
    marginTop: 7,
  },
  skelCharVa: {
    height: 9,
    width: '60%',
    marginTop: 5,
  },
  skelThemeRow: {
    height: 46,
  },
  skelStudio: {
    height: 28,
    width: 120,
    marginTop: 13,
  },
  themeExpand: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    gap: 5,
    paddingVertical: 8,
    borderRadius: 12,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.hairline,
  },
  themeExpandText: {
    fontFamily: font.semi,
    fontSize: 11,
    color: colors.accentHi,
    letterSpacing: 0.2,
  },
  skelRecTitle: {
    height: 11,
    width: '80%',
    marginTop: 8,
  },
});