import { useCallback, useMemo, useState } from 'react';
import { FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { Image } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { useRouter } from 'expo-router';
import { useDownloads, type DownloadItem } from '../../store/downloads';
import { font, gutter, type Palette } from '../../theme';
import { usePrefs, useThemedStyles } from '../../store/prefs';
import { haptic } from '../../utils/haptics';
import { ScreenHeader } from '../../components/ScreenHeader';
import { MoonMark } from '../../components/MoonMark';

const QUALITIES = [480, 720, 1080];

function formatBytes(bytes: number): string {
  if (bytes <= 0) return '0 MB';
  const mb = bytes / (1024 * 1024);
  if (mb >= 1024) return `${(mb / 1024).toFixed(2)} GB`;
  if (mb >= 10) return `${Math.round(mb)} MB`;
  return `${mb.toFixed(1)} MB`;
}

const statusMeta = (colors: Palette): Record<DownloadItem['status'], { label: string; color: string; icon: keyof typeof Ionicons.glyphMap }> => ({
  queued: { label: 'In queue', color: colors.info, icon: 'time-outline' },
  running: { label: 'Downloading', color: colors.accentHi, icon: 'arrow-down-circle' },
  paused: { label: 'Paused', color: colors.warning, icon: 'pause-circle' },
  done: { label: 'Saved offline', color: colors.success, icon: 'checkmark-circle' },
  error: { label: 'Failed', color: colors.danger, icon: 'alert-circle' },
});

function DownloadRow({
  item,
  index,
  onPlay,
  onPause,
  onResume,
  onRetry,
  onRemove,
}: {
  item: DownloadItem;
  index: number;
  onPlay: (item: DownloadItem) => void;
  onPause: (id: string) => void;
  onResume: (id: string) => void;
  onRetry: (id: string) => void;
  onRemove: (id: string) => void;
}) {
  const { colors, prefs } = usePrefs();
  const styles = useThemedStyles(makeStyles);
  const meta = statusMeta(colors)[item.status];
  const frac = item.total > 0 ? Math.min(1, item.done / item.total) : item.status === 'done' ? 1 : 0;
  const [confirming, setConfirming] = useState(false);

  return (
    <Animated.View entering={prefs.reduceMotion ? undefined : FadeInDown.delay(Math.min(index, 6) * 55).duration(420).springify().damping(20)}>
      <View style={styles.row}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${item.animeTitle} episode ${item.episode}`}
          style={({ pressed }) => [styles.rowMain, pressed && { opacity: 0.85 }]}
          onPress={() => (item.status === 'done' ? onPlay(item) : undefined)}
        >
          <View style={styles.poster}>
            {item.poster ? (
              <Image
                source={{ uri: item.poster }}
                style={StyleSheet.absoluteFill}
                contentFit="cover"
                transition={220}
                cachePolicy="memory-disk"
                recyclingKey={`dl-${item.id}`}
              />
            ) : (
              <View style={styles.posterFallback}>
                <MoonMark size={18} dim />
              </View>
            )}
            {item.status === 'done' && (
              <View style={styles.playOverlay}>
                <Ionicons name="play" size={16} color={colors.white} />
              </View>
            )}
          </View>
          <View style={styles.info}>
            <Text style={styles.rowTitle} numberOfLines={1}>{item.animeTitle}</Text>
            <Text style={styles.rowEp} numberOfLines={1}>
              EP {item.episode}
              {item.episodeTitle ? ` · ${item.episodeTitle}` : ''}
            </Text>
            <View style={styles.statusRow}>
              <Ionicons name={meta.icon} size={11} color={meta.color} />
              <Text style={[styles.statusText, { color: meta.color }]}>
                {item.status === 'running' && item.total > 0
                  ? `${Math.round(frac * 100)}% · ${item.done}/${item.total}`
                  : meta.label}
              </Text>
              {!!item.height && <Text style={styles.sizeText}>{item.height}p</Text>}
              {!!item.bytes && <Text style={styles.sizeText}>{formatBytes(item.bytes)}</Text>}
            </View>
            {item.status !== 'done' && item.status !== 'error' && (
              <View style={styles.track}>
                <LinearGradient
                  colors={[colors.violet, colors.accentHi]}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 0 }}
                  style={[styles.trackFill, { width: `${Math.max(frac * 100, item.status === 'running' ? 3 : 0)}%` }]}
                />
              </View>
            )}
            {item.status === 'error' && !!item.error && (
              <Text style={styles.errorText} numberOfLines={2}>{item.error}</Text>
            )}
          </View>
        </Pressable>

        <View style={styles.actions}>
          {item.status === 'running' || item.status === 'queued' ? (
            <IconAction icon="pause" label={`Pause episode ${item.episode}`} tint={colors.warning} onPress={() => onPause(item.id)} />
          ) : item.status === 'paused' ? (
            <IconAction icon="play" label={`Resume episode ${item.episode}`} tint={colors.success} onPress={() => onResume(item.id)} />
          ) : item.status === 'error' ? (
            <IconAction icon="refresh" label={`Retry episode ${item.episode}`} tint={colors.info} onPress={() => onRetry(item.id)} />
          ) : null}
          {confirming ? (
            <IconAction icon="checkmark" label={`Confirm delete episode ${item.episode}`} tint={colors.danger} onPress={() => onRemove(item.id)} />
          ) : (
            <IconAction
              icon="trash-outline"
              label={`Delete episode ${item.episode}`}
              tint={colors.textFaint}
              onPress={() => {
                if (item.status === 'done') {
                  haptic('light');
                  setConfirming(true);
                  setTimeout(() => setConfirming(false), 3000);
                } else {
                  onRemove(item.id);
                }
              }}
            />
          )}
        </View>
      </View>
    </Animated.View>
  );
}

function IconAction({
  icon,
  label,
  tint,
  onPress,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  tint: string;
  onPress: () => void;
}) {
  const styles = useThemedStyles(makeStyles);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={6}
      onPress={() => {
        haptic('light');
        onPress();
      }}
      style={({ pressed }) => [styles.iconBtn, pressed && { opacity: 0.65, transform: [{ scale: 0.92 }] }]}
    >
      <Ionicons name={icon} size={15} color={tint} />
    </Pressable>
  );
}

export default function DownloadsScreen() {
  const router = useRouter();
  const dl = useDownloads();
  const { colors } = usePrefs();
  const styles = useThemedStyles(makeStyles);

  const active = dl.items.filter((i) => i.status === 'running' || i.status === 'queued');
  const paused = dl.items.filter((i) => i.status === 'paused');
  const finished = dl.items.filter((i) => i.status === 'done');

  const storageFrac = useMemo(() => {
    // Without a free-space reading (web) a full bar would be a lie.
    if (dl.freeBytes <= 0) return 0;
    return Math.min(1, dl.usedBytes / (dl.usedBytes + dl.freeBytes));
  }, [dl.usedBytes, dl.freeBytes]);

  const play = useCallback(
    (item: DownloadItem) => {
      router.push({
        pathname: '/watch/[malId]/[ep]',
        params: { malId: String(item.malId), ep: String(item.episode), type: item.type, offline: '1' },
      });
    },
    [router]
  );

  return (
    <View style={styles.root}>
      <ScreenHeader
        title="Downloads"
        right={
          dl.items.length > 0 ? (
            <View style={styles.countChip}>
              <Text style={styles.countText}>{dl.items.length}</Text>
            </View>
          ) : undefined
        }
      />

      <FlatList
        data={dl.items}
        keyExtractor={(item) => item.id}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.list}
        ListHeaderComponent={
          <View style={styles.head}>
            <View style={styles.storageCard}>
              <View style={styles.storageHead}>
                <View style={styles.storageIcon}>
                  <Ionicons name="albums-outline" size={15} color={colors.violet} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.storageTitle}>{formatBytes(dl.usedBytes)} saved</Text>
                  <Text style={styles.storageSub}>
                    {dl.supported ? `${formatBytes(dl.freeBytes)} free on this device` : 'Device storage'}
                  </Text>
                </View>
                <Text style={styles.storageCount}>{dl.items.length} eps</Text>
              </View>
              <View style={styles.storageTrack}>
                <LinearGradient
                  colors={[colors.violet, colors.accentHi]}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 0 }}
                  style={[styles.storageFill, { width: `${Math.max(storageFrac * 100, dl.usedBytes > 0 ? 2 : 0)}%` }]}
                />
              </View>
            </View>

            {!dl.supported && (
              <View style={styles.notice}>
                <Ionicons name="phone-portrait-outline" size={16} color={colors.info} />
                <Text style={styles.noticeText}>
                  Saving episodes uses the device filesystem, so it runs in the Tsuki Android app. Queue anything here and it
                  will download on your phone.
                </Text>
              </View>
            )}

            <View style={styles.qualityRow}>
              <Text style={styles.qualityLabel}>Save at</Text>
              {QUALITIES.map((q) => (
                <Pressable
                  key={q}
                  accessibilityRole="button"
                  accessibilityLabel={`Download quality ${q}p`}
                  accessibilityState={{ selected: dl.maxHeight === q }}
                  onPress={() => {
                    haptic('light');
                    dl.setMaxHeight(q);
                  }}
                  style={({ pressed }) => [styles.qualityChip, dl.maxHeight === q && styles.qualityChipOn, pressed && { opacity: 0.75 }]}
                >
                  <Text style={[styles.qualityText, dl.maxHeight === q && styles.qualityTextOn]}>{q}p</Text>
                </Pressable>
              ))}
            </View>

            {dl.items.length > 0 && (
              <View style={styles.bulkRow}>
                {active.length > 0 && (
                  <BulkButton icon="pause" label="Pause all" onPress={dl.pauseAll} />
                )}
                {paused.length > 0 && (
                  <BulkButton icon="play" label="Resume all" onPress={dl.resumeAll} />
                )}
                {finished.length > 0 && (
                  <BulkButton icon="trash-outline" label="Clear saved" onPress={dl.clearFinished} />
                )}
              </View>
            )}
          </View>
        }
        ListEmptyComponent={
          dl.loaded ? (
            <View style={styles.center}>
              <View style={styles.emptyIcon}>
                <Ionicons name="cloud-download-outline" size={30} color={colors.textFaint} />
              </View>
              <Text style={styles.centerTitle}>No offline episodes</Text>
              <Text style={styles.centerBody}>
                Open any title, pick an episode and hit the download arrow. Saved episodes play without a connection.
              </Text>
            </View>
          ) : <View />
        }
        renderItem={({ item, index }) => (
          <DownloadRow
            item={item}
            index={index}
            onPlay={play}
            onPause={dl.pause}
            onResume={dl.resume}
            onRetry={dl.retry}
            onRemove={dl.remove}
          />
        )}
      />
    </View>
  );
}

function BulkButton({ icon, label, onPress }: { icon: keyof typeof Ionicons.glyphMap; label: string; onPress: () => void }) {
  const { colors } = usePrefs();
  const styles = useThemedStyles(makeStyles);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={() => {
        haptic('light');
        onPress();
      }}
      style={({ pressed }) => [styles.bulkBtn, pressed && { opacity: 0.7 }]}
    >
      <Ionicons name={icon} size={12} color={colors.textDim} />
      <Text style={styles.bulkText}>{label}</Text>
    </Pressable>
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
    fontSize: 12,
    color: colors.accentHi,
  },
  list: {
    paddingHorizontal: gutter,
    gap: 12,
    paddingBottom: 130,
  },
  head: {
    gap: 14,
    paddingBottom: 4,
  },
  storageCard: {
    backgroundColor: colors.surface,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: colors.hairline,
    padding: 14,
    gap: 12,
  },
  storageHead: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 11,
  },
  storageIcon: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    backgroundColor: colors.violetSoft,
  },
  storageTitle: {
    fontFamily: font.displayBold,
    fontSize: 16,
    color: colors.text,
    letterSpacing: -0.2,
  },
  storageSub: {
    marginTop: 2,
    fontFamily: font.medium,
    fontSize: 10.5,
    color: colors.textFaint,
  },
  storageCount: {
    fontFamily: font.semi,
    fontSize: 11,
    color: colors.violet,
  },
  storageTrack: {
    height: 5,
    borderRadius: 3,
    backgroundColor: colors.surfaceHi,
    overflow: 'hidden' as const,
  },
  storageFill: {
    height: '100%',
    borderRadius: 3,
  },
  notice: {
    flexDirection: 'row' as const,
    gap: 10,
    backgroundColor: colors.infoSoft,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.infoBorder,
    padding: 13,
  },
  noticeText: {
    flex: 1,
    fontFamily: font.regular,
    fontSize: 11.5,
    lineHeight: 17,
    color: colors.textDim,
  },
  qualityRow: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 7,
  },
  qualityLabel: {
    fontFamily: font.semi,
    fontSize: 10,
    letterSpacing: 1,
    textTransform: 'uppercase' as const,
    color: colors.textFaint,
    marginRight: 3,
  },
  qualityChip: {
    paddingHorizontal: 13,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.hairline,
  },
  qualityChipOn: {
    backgroundColor: colors.accentSoft,
    borderColor: colors.accentBorder,
  },
  qualityText: {
    fontFamily: font.semi,
    fontSize: 11,
    color: colors.textDim,
  },
  qualityTextOn: {
    color: colors.accentHi,
  },
  bulkRow: {
    flexDirection: 'row' as const,
    gap: 8,
    flexWrap: 'wrap' as const,
  },
  bulkBtn: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 5,
    paddingHorizontal: 12,
    height: 32,
    borderRadius: 999,
    backgroundColor: colors.surfaceHi,
    borderWidth: 1,
    borderColor: colors.hairline,
  },
  bulkText: {
    fontFamily: font.medium,
    fontSize: 11,
    color: colors.textDim,
  },
  row: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 8,
    backgroundColor: colors.surface,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.hairline,
    padding: 12,
  },
  rowMain: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 12,
  },
  poster: {
    width: 54,
    height: 78,
    borderRadius: 10,
    overflow: 'hidden' as const,
    backgroundColor: colors.surfaceHi,
  },
  posterFallback: {
    flex: 1,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
  },
  playOverlay: {
    ...StyleSheet.absoluteFill,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    backgroundColor: 'rgba(5,5,10,0.45)',
  },
  info: {
    flex: 1,
    minWidth: 0,
    gap: 3,
  },
  rowTitle: {
    fontFamily: font.semi,
    fontSize: 13,
    color: colors.text,
    letterSpacing: 0.1,
  },
  rowEp: {
    fontFamily: font.regular,
    fontSize: 10.5,
    color: colors.textFaint,
  },
  statusRow: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 5,
    marginTop: 2,
    flexWrap: 'wrap' as const,
  },
  statusText: {
    fontFamily: font.semi,
    fontSize: 10,
    letterSpacing: 0.2,
  },
  sizeText: {
    fontFamily: font.medium,
    fontSize: 9.5,
    color: colors.textFaint,
  },
  track: {
    height: 4,
    borderRadius: 2,
    backgroundColor: colors.surfaceHi,
    overflow: 'hidden' as const,
    marginTop: 5,
  },
  trackFill: {
    height: '100%',
    borderRadius: 2,
  },
  errorText: {
    marginTop: 3,
    fontFamily: font.regular,
    fontSize: 10,
    lineHeight: 14,
    color: colors.danger,
  },
  actions: {
    gap: 7,
  },
  iconBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    backgroundColor: colors.surfaceHi,
    borderWidth: 1,
    borderColor: colors.hairline,
  },
  center: {
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    paddingHorizontal: 30,
    gap: 11,
    paddingTop: 54,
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
});