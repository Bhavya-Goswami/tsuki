import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, SectionList, StyleSheet, Text, View } from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { Image } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { useRouter, useScrollToTop } from 'expo-router';
import { useDownloads, type DownloadItem } from '../../store/downloads';
import { font, gutter, type Palette } from '../../theme';
import { usePrefs, useThemedStyles } from '../../store/prefs';
import { haptic } from '../../utils/haptics';
import { ScreenHeader } from '../../components/ScreenHeader';
import { MoonMark } from '../../components/MoonMark';

const QUALITIES = [480, 720, 1080];
const LOW_SPACE = 500 * 1024 * 1024;

function formatBytes(bytes: number): string {
  if (bytes <= 0) return '0 MB';
  const mb = bytes / (1024 * 1024);
  if (mb >= 1024) return `${(mb / 1024).toFixed(2)} GB`;
  if (mb >= 10) return `${Math.round(mb)} MB`;
  return `${mb.toFixed(1)} MB`;
}

function formatSpeed(bytesPerSecond: number): string {
  if (bytesPerSecond >= 1_000_000) return `${(bytesPerSecond / 1_000_000).toFixed(1)} MB/s`;
  if (bytesPerSecond >= 1000) return `${Math.round(bytesPerSecond / 1000)} KB/s`;
  return '0 KB/s';
}

function formatEta(seconds: number): string {
  if (seconds < 60) return `${Math.max(0, Math.ceil(seconds))}s`;
  if (seconds < 3600) return `${Math.ceil(seconds / 60)}m`;
  return `${Math.floor(seconds / 3600)}h ${Math.round((seconds % 3600) / 60)}m`;
}

const statusMeta = (colors: Palette): Record<DownloadItem['status'], { label: string; color: string; icon: keyof typeof Ionicons.glyphMap }> => ({
  queued: { label: 'In queue', color: colors.info, icon: 'time-outline' },
  running: { label: 'Downloading', color: colors.accentHi, icon: 'arrow-down-circle' },
  paused: { label: 'Paused', color: colors.warning, icon: 'pause-circle' },
  done: { label: 'Saved offline', color: colors.success, icon: 'checkmark-circle' },
  error: { label: 'Failed', color: colors.danger, icon: 'alert-circle' },
});

interface DownloadRowProps {
  item: DownloadItem;
  index: number;
  queuePosition: number;
  canMoveUp: boolean;
  onPlay: (item: DownloadItem) => void;
  onPause: (id: string) => void;
  onResume: (id: string) => void;
  onRetry: (id: string) => void;
  onRemove: (id: string) => void;
  onMoveUp: (id: string) => void;
}

function DownloadRow({
  item,
  index,
  queuePosition,
  canMoveUp,
  onPlay,
  onPause,
  onResume,
  onRetry,
  onRemove,
  onMoveUp,
}: DownloadRowProps) {
  const { colors, prefs } = usePrefs();
  const styles = useThemedStyles(makeStyles);
  const meta = statusMeta(colors)[item.status];
  const frac = item.total > 0 ? Math.min(1, item.done / item.total) : item.status === 'done' ? 1 : 0;
  const [confirming, setConfirming] = useState(false);
  const confirmTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => () => {
    if (confirmTimer.current) clearTimeout(confirmTimer.current);
  }, []);

  const status = item.status === 'running'
    ? [
        item.total > 0 ? `${Math.round(frac * 100)}%` : 'Starting',
        item.speed > 0 ? formatSpeed(item.speed) : null,
        item.etaSeconds > 0 ? `${formatEta(item.etaSeconds)} left` : null,
      ].filter(Boolean).join(' · ')
    : item.status === 'queued'
      ? `Queued · #${queuePosition}`
      : meta.label;
  const quality = item.height || item.maxHeight;

  return (
    <Animated.View entering={prefs.reduceMotion ? undefined : FadeInDown.delay(Math.min(index, 6) * 45).duration(380).springify().damping(20)}>
      <View style={[styles.row, item.status === 'running' && styles.rowRunning]}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${item.animeTitle} episode ${item.episode}. ${status}`}
          android_ripple={{ color: colors.surfaceHi }}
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
            <Text style={styles.rowTitle} numberOfLines={2}>{item.animeTitle}</Text>
            <View style={styles.epRow}>
              <Text style={styles.rowEp} numberOfLines={1}>
                EP {item.episode}{item.episodeTitle ? ` · ${item.episodeTitle}` : ''}
              </Text>
              <View style={styles.langChip}>
                <Text style={styles.langText}>{item.type.toUpperCase()}</Text>
              </View>
            </View>
            <View style={styles.statusRow}>
              <Ionicons name={meta.icon} size={11} color={meta.color} />
              <Text style={[styles.statusText, { color: meta.color }]}>{status}</Text>
            </View>
            <View style={styles.detailRow}>
              {!!quality && <Text style={styles.qualityText}>{quality}p</Text>}
              {!!item.bytes && <Text style={styles.sizeText}>{formatBytes(item.bytes)}</Text>}
              {item.status === 'done' && <Text style={styles.offlineText}>Offline ready</Text>}
            </View>
            {item.status !== 'done' && item.status !== 'error' && (
              <View style={styles.track}>
                <LinearGradient
                  colors={item.status === 'paused' ? [colors.warning, colors.warning] : [colors.violet, colors.accentHi]}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 0 }}
                  style={[styles.trackFill, { width: `${Math.max(frac * 100, item.status === 'running' ? 3 : 0)}%`, opacity: item.status === 'paused' ? 0.55 : 1 }]}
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
          {canMoveUp && (
            <IconAction icon="chevron-up" label={`Move episode ${item.episode} up in queue`} tint={colors.textDim} onPress={() => onMoveUp(item.id)} />
          )}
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
                  confirmTimer.current = setTimeout(() => setConfirming(false), 3000);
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
      hitSlop={8}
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

interface DownloadSection {
  title: string;
  detail: string;
  tone: 'accent' | 'warning' | 'danger' | 'success';
  data: DownloadItem[];
}

export default function DownloadsScreen() {
  const router = useRouter();
  const dl = useDownloads();
  const { colors } = usePrefs();
  const styles = useThemedStyles(makeStyles);
  const listRef = useRef<SectionList<DownloadItem, DownloadSection>>(null);
  const scrollRef = useRef({ scrollToTop: () => listRef.current?.getScrollResponder()?.scrollTo({ y: 0, animated: false }) });
  const [confirmClear, setConfirmClear] = useState(false);
  const clearTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useScrollToTop(scrollRef);

  useEffect(() => () => {
    if (clearTimer.current) clearTimeout(clearTimer.current);
  }, []);

  const active = useMemo(() => dl.items.filter((item) => item.status === 'running' || item.status === 'queued'), [dl.items]);
  const paused = useMemo(() => dl.items.filter((item) => item.status === 'paused'), [dl.items]);
  const failed = useMemo(() => dl.items.filter((item) => item.status === 'error'), [dl.items]);
  const finished = useMemo(() => dl.items.filter((item) => item.status === 'done'), [dl.items]);
  const running = active.find((item) => item.status === 'running') ?? null;
  const queued = useMemo(() => dl.items.filter((item) => item.status === 'queued'), [dl.items]);
  const queuePositions = useMemo(() => new Map(queued.map((item, index) => [item.id, index + 1])), [queued]);
  const savedBytes = useMemo(() => finished.reduce((sum, item) => sum + item.bytes, 0), [finished]);

  const sections = useMemo<DownloadSection[]>(() => {
    const all: DownloadSection[] = [
      {
        title: 'Active queue',
        detail: running ? `${formatSpeed(running.speed)}${running.etaSeconds > 0 ? ` · ${formatEta(running.etaSeconds)} left` : ''}` : `${queued.length} waiting`,
        tone: 'accent',
        data: active,
      },
      { title: 'Paused', detail: 'Resume whenever you’re ready', tone: 'warning', data: paused },
      { title: 'Needs attention', detail: 'Retry or remove failed episodes', tone: 'danger', data: failed },
      { title: 'Saved offline', detail: formatBytes(savedBytes), tone: 'success', data: finished },
    ];
    return all.filter((section) => section.data.length > 0);
  }, [active, failed, finished, paused, queued.length, running, savedBytes]);

  const storageFrac = useMemo(() => {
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

  const clearSaved = useCallback(() => {
    if (!confirmClear) {
      setConfirmClear(true);
      clearTimer.current = setTimeout(() => setConfirmClear(false), 3000);
      return;
    }
    if (clearTimer.current) clearTimeout(clearTimer.current);
    setConfirmClear(false);
    dl.clearFinished();
  }, [confirmClear, dl]);

  const retryFailed = useCallback(() => {
    for (const item of failed) dl.retry(item.id);
  }, [dl, failed]);

  const renderSectionHeader = useCallback(({ section }: { section: DownloadSection }) => {
    const color = section.tone === 'accent' ? colors.accentHi
      : section.tone === 'warning' ? colors.warning
        : section.tone === 'danger' ? colors.danger
          : colors.success;
    return (
      <View style={styles.sectionHeader}>
        <View style={[styles.sectionDot, { backgroundColor: color }]} />
        <Text style={styles.sectionTitle}>{section.title}</Text>
        <Text style={styles.sectionCount}>{section.data.length}</Text>
        <Text style={styles.sectionDetail} numberOfLines={1}>{section.detail}</Text>
      </View>
    );
  }, [colors, styles]);

  return (
    <View style={styles.root}>
      <ScreenHeader
        title="Downloads"
        right={dl.items.length > 0 ? (
          <View style={styles.countChip}>
            <Text style={styles.countText}>{finished.length || active.length || dl.items.length}</Text>
          </View>
        ) : undefined}
      />

      <SectionList
        ref={listRef}
        sections={sections}
        keyExtractor={(item) => item.id}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.list}
        ListHeaderComponent={
          <View style={styles.head}>
            <View style={[styles.overview, active.length > 0 && styles.overviewActive]}>
              <View style={styles.overviewHead}>
                <View style={styles.overviewIcon}>
                  <Ionicons name={running ? 'arrow-down-circle' : 'checkmark-circle'} size={19} color={running ? colors.accentHi : colors.success} />
                </View>
                <View style={styles.overviewCopy}>
                  <Text style={styles.overviewTitle}>{running ? 'Downloading now' : active.length ? 'Queue ready' : 'Queue clear'}</Text>
                  <Text style={styles.overviewSub} numberOfLines={1}>
                    {running ? `${running.animeTitle} · EP ${running.episode}` : active.length ? `${active.length} episode${active.length === 1 ? '' : 's'} waiting` : 'Your saved episodes are ready offline'}
                  </Text>
                </View>
                <View style={styles.backgroundChip}>
                  <Ionicons name={dl.backgroundDownloads ? 'cloud-done-outline' : 'phone-portrait-outline'} size={11} color={colors.accentHi} />
                  <Text style={styles.backgroundText}>{dl.backgroundDownloads ? 'Background' : 'In-app'}</Text>
                </View>
              </View>
              {!!active.length && (
                <View style={styles.statsRow}>
                  <View style={styles.stat}>
                    <Text style={styles.statLabel}>SPEED</Text>
                    <Text style={styles.statValue}>{formatSpeed(running?.speed ?? 0)}</Text>
                  </View>
                  <View style={styles.stat}>
                    <Text style={styles.statLabel}>CURRENT ETA</Text>
                    <Text style={styles.statValue}>{running?.etaSeconds ? formatEta(running.etaSeconds) : '—'}</Text>
                  </View>
                  <View style={styles.stat}>
                    <Text style={styles.statLabel}>IN QUEUE</Text>
                    <Text style={styles.statValue}>{queued.length}</Text>
                  </View>
                </View>
              )}
            </View>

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
                <Text style={styles.storageCount}>{finished.length} eps</Text>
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
              <View style={[styles.notice, styles.noticeInfo]}>
                <Ionicons name="phone-portrait-outline" size={16} color={colors.info} />
                <Text style={styles.noticeText}>Downloads use the device filesystem and run in the Tsuki Android app.</Text>
              </View>
            )}
            {dl.supported && dl.freeBytes > 0 && dl.freeBytes < LOW_SPACE && (
              <View style={[styles.notice, styles.noticeWarning]}>
                <Ionicons name="warning-outline" size={16} color={colors.warning} />
                <Text style={styles.noticeText}>Less than 500 MB is free. The queue will pause rather than fill your device.</Text>
              </View>
            )}

            <View style={styles.qualityRow}>
              <View style={styles.qualityCopy}>
                <Text style={styles.qualityLabel}>New downloads</Text>
                <Text style={styles.qualityHint}>Quality is saved per episode</Text>
              </View>
              {QUALITIES.map((q) => (
                <Pressable
                  key={q}
                  accessibilityRole="button"
                  accessibilityLabel={`Download quality ${q}p`}
                  accessibilityState={{ selected: dl.maxHeight === q }}
                  hitSlop={8}
                  onPress={() => {
                    haptic('light');
                    dl.setMaxHeight(q);
                  }}
                  style={({ pressed }) => [styles.qualityChip, dl.maxHeight === q && styles.qualityChipOn, pressed && { opacity: 0.75 }]}
                >
                  <Text style={[styles.qualityChipText, dl.maxHeight === q && styles.qualityChipTextOn]}>{q}p</Text>
                </Pressable>
              ))}
            </View>

            {dl.items.length > 0 && (
              <View style={styles.bulkRow}>
                {active.length > 0 && <BulkButton icon="pause" label="Pause all" onPress={dl.pauseAll} />}
                {paused.length > 0 && <BulkButton icon="play" label="Resume all" onPress={dl.resumeAll} />}
                {failed.length > 0 && <BulkButton icon="refresh" label="Retry failed" onPress={retryFailed} />}
                {finished.length > 0 && (
                  <BulkButton
                    icon={confirmClear ? 'checkmark' : 'trash-outline'}
                    label={confirmClear ? 'Confirm clear' : 'Clear saved'}
                    danger={confirmClear}
                    onPress={clearSaved}
                  />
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
                Open a title and download an episode, or use Bulk download for a whole range.
                {dl.backgroundDownloads ? ' The queue keeps running when you leave Tsuki.' : ''}
              </Text>
              <Pressable accessibilityRole="button" style={styles.browseBtn} onPress={() => router.push('/')}>
                <Text style={styles.browseText}>Browse anime</Text>
                <Ionicons name="arrow-forward" size={13} color={colors.onAccent} />
              </Pressable>
            </View>
          ) : <View />
        }
        renderItem={({ item, index }) => {
          const queuePosition = queuePositions.get(item.id) ?? 0;
          return (
            <DownloadRow
              item={item}
              index={index}
              queuePosition={queuePosition}
              canMoveUp={item.status === 'queued' && queuePosition > 1}
              onPlay={play}
              onPause={dl.pause}
              onResume={dl.resume}
              onRetry={dl.retry}
              onRemove={dl.remove}
              onMoveUp={dl.moveUp}
            />
          );
        }}
        renderSectionHeader={renderSectionHeader}
        ListFooterComponent={dl.items.length > 0 ? (
          <Text style={styles.footer}>
            {dl.backgroundDownloads
              ? 'Downloads continue in the background. Android may restrict them if battery optimization is enabled.'
              : 'Downloads run while Tsuki is open.'}
          </Text>
        ) : undefined}
      />
    </View>
  );
}

function BulkButton({
  icon,
  label,
  onPress,
  danger,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  onPress: () => void;
  danger?: boolean;
}) {
  const { colors } = usePrefs();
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
      style={({ pressed }) => [styles.bulkBtn, danger && styles.bulkBtnDanger, pressed && { opacity: 0.7 }]}
    >
      <Ionicons name={icon} size={12} color={danger ? colors.danger : colors.textDim} />
      <Text style={[styles.bulkText, danger && styles.bulkTextDanger]}>{label}</Text>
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
    fontVariant: ['tabular-nums' as const],
    fontSize: 12,
    color: colors.accentHi,
  },
  list: {
    paddingHorizontal: gutter,
    gap: 10,
    paddingBottom: 130,
  },
  head: {
    gap: 12,
    paddingBottom: 6,
  },
  overview: {
    borderRadius: 19,
    borderWidth: 1,
    borderColor: colors.hairline,
    backgroundColor: colors.surface,
    padding: 14,
    gap: 14,
  },
  overviewActive: {
    borderColor: colors.accentBorder,
    backgroundColor: colors.accentSoft,
  },
  overviewHead: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 10,
  },
  overviewIcon: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    backgroundColor: colors.surfaceHi,
    borderWidth: 1,
    borderColor: colors.hairline,
  },
  overviewCopy: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  overviewTitle: {
    fontFamily: font.displayBold,
    fontSize: 15.5,
    color: colors.text,
    letterSpacing: -0.2,
  },
  overviewSub: {
    fontFamily: font.medium,
    fontSize: 10.5,
    color: colors.textFaint,
  },
  backgroundChip: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 5,
    borderRadius: 999,
    backgroundColor: colors.surfaceHi,
    borderWidth: 1,
    borderColor: colors.hairline,
  },
  backgroundText: {
    fontFamily: font.semi,
    fontSize: 9,
    color: colors.accentHi,
  },
  statsRow: {
    flexDirection: 'row' as const,
    borderTopWidth: 1,
    borderTopColor: colors.hairline,
    paddingTop: 12,
  },
  stat: {
    flex: 1,
    gap: 3,
  },
  statLabel: {
    fontFamily: font.bold,
    fontSize: 8,
    letterSpacing: 0.9,
    color: colors.textFaint,
  },
  statValue: {
    fontFamily: font.semi,
    fontVariant: ['tabular-nums' as const],
    fontSize: 13,
    color: colors.text,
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
    fontVariant: ['tabular-nums' as const],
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
    borderRadius: 15,
    borderWidth: 1,
    padding: 12,
  },
  noticeInfo: {
    backgroundColor: colors.infoSoft,
    borderColor: colors.infoBorder,
  },
  noticeWarning: {
    backgroundColor: colors.warningSoft,
    borderColor: colors.warningBorder,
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
  qualityCopy: {
    flex: 1,
    minWidth: 0,
  },
  qualityLabel: {
    fontFamily: font.semi,
    fontSize: 11,
    color: colors.textDim,
  },
  qualityHint: {
    marginTop: 1,
    fontFamily: font.regular,
    fontSize: 9.5,
    color: colors.textFaint,
  },
  qualityChip: {
    paddingHorizontal: 12,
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
  qualityChipText: {
    fontFamily: font.semi,
    fontSize: 11,
    color: colors.textDim,
  },
  qualityChipTextOn: {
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
  bulkBtnDanger: {
    backgroundColor: colors.dangerSoft,
    borderColor: colors.dangerBorder,
  },
  bulkText: {
    fontFamily: font.medium,
    fontSize: 11,
    color: colors.textDim,
  },
  bulkTextDanger: {
    color: colors.danger,
  },
  sectionHeader: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 7,
    paddingTop: 10,
    paddingBottom: 2,
  },
  sectionDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  sectionTitle: {
    fontFamily: font.semi,
    fontSize: 13,
    color: colors.text,
  },
  sectionCount: {
    fontFamily: font.semi,
    fontVariant: ['tabular-nums' as const],
    fontSize: 10,
    color: colors.textFaint,
  },
  sectionDetail: {
    flex: 1,
    textAlign: 'right' as const,
    fontFamily: font.medium,
    fontSize: 9.5,
    color: colors.textFaint,
  },
  row: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 8,
    backgroundColor: colors.surface,
    borderRadius: 16,
    overflow: 'hidden' as const,
    borderWidth: 1,
    borderColor: colors.hairline,
    padding: 12,
  },
  rowRunning: {
    borderColor: colors.accentBorder,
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
    lineHeight: 17,
    color: colors.text,
    letterSpacing: 0.1,
  },
  rowEp: {
    flexShrink: 1,
    fontFamily: font.regular,
    fontSize: 10.5,
    color: colors.textFaint,
  },
  epRow: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 6,
  },
  langChip: {
    paddingHorizontal: 5,
    paddingVertical: 1.5,
    borderRadius: 5,
    backgroundColor: colors.violetSoft,
  },
  langText: {
    fontFamily: font.semi,
    fontSize: 7.5,
    letterSpacing: 0.6,
    color: colors.violet,
  },
  statusRow: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 5,
    marginTop: 2,
    flexWrap: 'wrap' as const,
  },
  statusText: {
    flexShrink: 1,
    fontFamily: font.semi,
    fontVariant: ['tabular-nums' as const],
    fontSize: 10,
    letterSpacing: 0.2,
  },
  detailRow: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 7,
  },
  qualityText: {
    fontFamily: font.semi,
    fontSize: 9,
    color: colors.violet,
  },
  sizeText: {
    fontFamily: font.medium,
    fontVariant: ['tabular-nums' as const],
    fontSize: 9.5,
    color: colors.textFaint,
  },
  offlineText: {
    fontFamily: font.medium,
    fontSize: 9,
    color: colors.success,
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
  browseBtn: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 7,
    marginTop: 5,
    paddingHorizontal: 17,
    height: 38,
    borderRadius: 999,
    backgroundColor: colors.accent,
  },
  browseText: {
    fontFamily: font.semi,
    fontSize: 12,
    color: colors.onAccent,
  },
  footer: {
    paddingHorizontal: 12,
    paddingTop: 22,
    fontFamily: font.regular,
    fontSize: 10,
    lineHeight: 15,
    color: colors.textFaint,
    textAlign: 'center' as const,
  },
});
