import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View, type ScrollViewInstance } from 'react-native';
import { useRouter, useScrollToTop } from 'expo-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import Constants from 'expo-constants';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { Image } from 'expo-image';
import { getHealth } from '../../api/anivault';
import { ACCENTS, THEMES, font, gutter, rgba, type Palette } from '../../theme';
import { accentHexOf, usePrefs, useThemedStyles, type CardSize, type Prefs } from '../../store/prefs';
import { useMyList } from '../../store/mylist';
import { useWatched } from '../../store/watched';
import { clearAllPositions } from '../../store/positions';
import { clearDetailCache } from '../../store/detailCache';
import { haptic } from '../../utils/haptics';
import { SUB_DELAY_LIMIT, SUB_DELAY_STEP, clampDelay, delayLabel } from '../../player/subtitles';
import { ScreenHeader } from '../../components/ScreenHeader';
import { GlassButton } from '../../components/GlassButton';
import { MoonMark } from '../../components/MoonMark';
import { PulseDot } from '../../components/StatusChip';
import { Toggle } from '../../components/Toggle';

type IconName = keyof typeof Ionicons.glyphMap;

function Section({ icon, title, tint, children }: { icon: IconName; title: string; tint: string; children: ReactNode }) {
  const styles = useThemedStyles(makeStyles);
  return (
    <View style={styles.card}>
      <View style={styles.sectionHead}>
        <View style={[styles.sectionIcon, { backgroundColor: rgba(tint, 0.13) }]}>
          <Ionicons name={icon} size={13} color={tint} />
        </View>
        <Text style={styles.sectionTitle}>{title}</Text>
      </View>
      {children}
    </View>
  );
}

function ToggleRow({
  label,
  sub,
  value,
  onChange,
  last,
}: {
  label: string;
  sub?: string;
  value: boolean;
  onChange: (v: boolean) => void;
  last?: boolean;
}) {
  const styles = useThemedStyles(makeStyles);
  return (
    <View style={[styles.row, !last && styles.rowDivider]}>
      <View style={styles.rowText}>
        <Text style={styles.rowLabel}>{label}</Text>
        {!!sub && <Text style={styles.rowSub}>{sub}</Text>}
      </View>
      <Toggle
        label={label}
        value={value}
        onChange={(v) => {
          haptic('select');
          onChange(v);
        }}
      />
    </View>
  );
}

function ChoiceRow({
  label,
  sub,
  options,
  value,
  onChange,
  last,
}: {
  label: string;
  sub?: string;
  options: { value: string; label: string }[];
  value: string;
  onChange: (v: string) => void;
  last?: boolean;
}) {
  const styles = useThemedStyles(makeStyles);
  return (
    <View style={[styles.choiceRow, !last && styles.rowDivider]}>
      <Text style={styles.rowLabel}>{label}</Text>
      {!!sub && <Text style={styles.rowSub}>{sub}</Text>}
      <View style={styles.chips}>
        {options.map((o) => {
          const active = o.value === value;
          return (
            <Pressable
              key={o.value}
              accessibilityRole="button"
              accessibilityLabel={`${label}: ${o.label}`}
              accessibilityState={{ selected: active }}
              onPress={() => {
                haptic('select');
                onChange(o.value);
              }}
              style={({ pressed }) => [styles.chip, active && styles.chipActive, pressed && { opacity: 0.75 }]}
            >
              <Text style={[styles.chipText, active && styles.chipTextActive]}>{o.label}</Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

function StepperRow({
  label,
  sub,
  value,
  onChange,
  step,
  min,
  max,
  format,
  last,
}: {
  label: string;
  sub?: string;
  value: number;
  onChange: (v: number) => void;
  step: number;
  min: number;
  max: number;
  format: (v: number) => string;
  last?: boolean;
}) {
  const styles = useThemedStyles(makeStyles);
  const nudge = (delta: number) => {
    haptic('select');
    onChange(Math.min(max, Math.max(min, Number((value + delta).toFixed(1)))));
  };
  return (
    <View style={[styles.choiceRow, !last && styles.rowDivider]}>
      <Text style={styles.rowLabel}>{label}</Text>
      {!!sub && <Text style={styles.rowSub}>{sub}</Text>}
      <View style={styles.chips}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${label}: ${step}s earlier`}
          disabled={value <= min}
          onPress={() => nudge(-step)}
          style={({ pressed }) => [styles.chip, pressed && { opacity: 0.75 }, value <= min && { opacity: 0.4 }]}
        >
          <Text style={styles.chipText}>−{step}s</Text>
        </Pressable>
        <View style={[styles.chip, styles.chipActive]}>
          <Text style={[styles.chipText, styles.chipTextActive]}>{format(value)}</Text>
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${label}: ${step}s later`}
          disabled={value >= max}
          onPress={() => nudge(step)}
          style={({ pressed }) => [styles.chip, pressed && { opacity: 0.75 }, value >= max && { opacity: 0.4 }]}
        >
          <Text style={styles.chipText}>+{step}s</Text>
        </Pressable>
      </View>
    </View>
  );
}

function NavRow({
  label,
  sub,
  icon,
  onPress,
}: {
  label: string;
  sub?: string;
  icon: IconName;
  onPress: () => void;
}) {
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
      style={({ pressed }) => [styles.row, styles.rowDivider, pressed && { opacity: 0.7 }]}
    >
      <View style={[styles.dangerIcon, { backgroundColor: colors.surfaceHi }]}>
        <Ionicons name={icon} size={14} color={colors.textDim} />
      </View>
      <View style={styles.rowText}>
        <Text style={styles.rowLabel}>{label}</Text>
        {!!sub && <Text style={styles.rowSub}>{sub}</Text>}
      </View>
      <Ionicons name="chevron-forward" size={16} color={colors.textFaint} />
    </Pressable>
  );
}

function DangerRow({
  icon,
  label,
  sub,
  cta,
  action,
  last,
}: {
  icon: IconName;
  label: string;
  sub: string;
  cta: string;
  action: () => void;
  last?: boolean;
}) {
  const { colors } = usePrefs();
  const styles = useThemedStyles(makeStyles);
  const [confirming, setConfirming] = useState(false);
  const [done, setDone] = useState(false);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);

  useEffect(() => () => timers.current.forEach(clearTimeout), []);

  const press = () => {
    haptic('light');
    if (done) return;
    if (!confirming) {
      setConfirming(true);
      timers.current.push(setTimeout(() => setConfirming(false), 3000));
      return;
    }
    action();
    setConfirming(false);
    setDone(true);
    timers.current.push(setTimeout(() => setDone(false), 2200));
  };

  return (
    <View style={[styles.row, !last && styles.rowDivider]}>
      <View style={[styles.dangerIcon, done && { backgroundColor: colors.successSoft }]}>
        <Ionicons name={done ? 'checkmark' : icon} size={14} color={done ? colors.success : colors.textDim} />
      </View>
      <View style={styles.rowText}>
        <Text style={styles.rowLabel}>{label}</Text>
        <Text style={styles.rowSub}>{sub}</Text>
      </View>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={confirming ? `Confirm: ${label}` : label}
        onPress={press}
        style={({ pressed }) => [
          styles.dangerBtn,
          confirming && { backgroundColor: colors.danger, borderColor: colors.danger },
          done && { backgroundColor: colors.successSoft, borderColor: colors.successBorder },
          pressed && { opacity: 0.75 },
        ]}
      >
        <Text style={[styles.dangerBtnText, confirming && { color: colors.white }, done && { color: colors.success }]}>
          {done ? 'Done' : confirming ? 'Confirm' : cta}
        </Text>
      </Pressable>
    </View>
  );
}

export default function SettingsScreen() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { colors, prefs, set, setHome, reset } = usePrefs();
  const myList = useMyList();
  const watched = useWatched();
  const styles = useThemedStyles(makeStyles);
  const scrollRef = useRef<ScrollViewInstance>(null);
  useScrollToTop(scrollRef);

  const health = useQuery({
    queryKey: ['health'],
    queryFn: getHealth,
    refetchInterval: 30000,
    retry: 0,
  });
  const connected = health.data?.status === 'ok';
  const statusLabel = health.isPending ? 'Checking…' : connected ? 'Connected' : 'Offline';
  const dotColor = health.isPending ? colors.textFaint : connected ? colors.success : colors.danger;
  const version = Constants.expoConfig?.version ?? '0.1.0';

  const themeLabel = THEMES.find((t) => t.id === prefs.theme)?.label ?? 'Midnight';
  const accentLabel = prefs.accent === 'custom' ? accentHexOf(prefs) : ACCENTS.find((a) => a.id === prefs.accent)?.label ?? 'Sakura';

  const clearCaches = () => {
    queryClient.clear();
    clearDetailCache();
    void Image.clearMemoryCache();
    void Image.clearDiskCache();
  };

  return (
    <View style={styles.root}>
      <ScreenHeader title="Settings" />
      <ScrollView ref={scrollRef} showsVerticalScrollIndicator={false} contentContainerStyle={styles.content}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Open Theme Studio"
          onPress={() => {
            haptic('light');
            router.push('/themes');
          }}
          style={({ pressed }) => [styles.studioCard, pressed && { opacity: 0.9 }]}
        >
          <LinearGradient
            colors={[rgba(colors.accent, 0.16), rgba(colors.violet, 0.1)]}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={styles.studioGlow}
            pointerEvents="none"
          />
          <LinearGradient
            colors={[colors.accent, colors.violet]}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={styles.studioIcon}
          >
            <Ionicons name="color-palette" size={19} color={colors.white} />
          </LinearGradient>
          <View style={styles.rowText}>
            <Text style={styles.studioTitle}>Theme Studio</Text>
            <Text style={styles.rowSub}>
              {themeLabel} · {accentLabel}
              {prefs.monochrome ? ' · Monochrome' : ''}
            </Text>
          </View>
          <View style={styles.studioDots}>
            <View style={[styles.studioDot, { backgroundColor: colors.bg }]} />
            <View style={[styles.studioDot, { backgroundColor: colors.surfaceHi }]} />
            <View style={[styles.studioDot, { backgroundColor: colors.accent }]} />
          </View>
          <Ionicons name="chevron-forward" size={15} color={colors.textFaint} />
        </Pressable>

        <Section icon="home" title="Home screen" tint={colors.accentHi}>
          <ToggleRow label="Spotlight carousel" sub="The big featured banner on top" value={prefs.home.hero} onChange={(v) => setHome('hero', v)} />
          <ToggleRow label="Season pulse" sub="Airing counts and season stats" value={prefs.home.stats} onChange={(v) => setHome('stats', v)} />
          <ToggleRow label="Continue watching" sub="Jump back into unfinished episodes" value={prefs.home.continue} onChange={(v) => setHome('continue', v)} />
          <ToggleRow label="Top 10 this week" value={prefs.home.top10} onChange={(v) => setHome('top10', v)} />
          <ToggleRow label="Seasonal lineup" value={prefs.home.lineup} onChange={(v) => setHome('lineup', v)} />
          <ToggleRow label="Highest rated" value={prefs.home.acclaimed} onChange={(v) => setHome('acclaimed', v)} />
          <ToggleRow label="All-time classics" value={prefs.home.classics} onChange={(v) => setHome('classics', v)} />
          <ToggleRow label="Genre mosaic" value={prefs.home.mosaic} onChange={(v) => setHome('mosaic', v)} />
          <ToggleRow label="Genre rows" sub="Browse-by-genre shelves" value={prefs.home.genreRows} onChange={(v) => setHome('genreRows', v)} />
          <ChoiceRow
            label="Cover size"
            options={[
              { value: 'compact', label: 'Compact' },
              { value: 'cozy', label: 'Cozy' },
              { value: 'large', label: 'Large' },
            ]}
            value={prefs.cardSize}
            onChange={(v) => set('cardSize', v as CardSize)}
          />
          <ToggleRow label="Score badges" sub="Show ★ scores on every cover" value={prefs.showScores} onChange={(v) => set('showScores', v)} />
          <ToggleRow label="Auto-rotate spotlight" sub="Cycle featured titles automatically" value={prefs.heroAutoplay} onChange={(v) => set('heroAutoplay', v)} last />
        </Section>

        <Section icon="play-circle" title="Playback" tint={colors.violet}>
          <ChoiceRow
            label="Default audio"
            sub="Which track new episodes start with"
            options={[
              { value: 'sub', label: 'Sub' },
              { value: 'dub', label: 'Dub' },
            ]}
            value={prefs.defaultAudio}
            onChange={(v) => set('defaultAudio', v as Prefs['defaultAudio'])}
          />
          <ChoiceRow
            label="Default speed"
            options={[0.5, 0.75, 1, 1.25, 1.5, 2].map((r) => ({ value: String(r), label: r === 1 ? '1×' : `${r}×` }))}
            value={String(prefs.defaultSpeed)}
            onChange={(v) => set('defaultSpeed', Number(v))}
          />
          <ChoiceRow
            label="Double-tap seek"
            sub="Seconds jumped by double-tap and arrow keys"
            options={[5, 10, 15, 30].map((s) => ({ value: String(s), label: `${s}s` }))}
            value={String(prefs.seekSeconds)}
            onChange={(v) => set('seekSeconds', Number(v))}
          />
          <ChoiceRow
            label="Streaming quality cap"
            sub="Limit auto quality to save data"
            options={[
              { value: 'auto', label: 'Auto' },
              { value: '1080', label: '1080p' },
              { value: '720', label: '720p' },
              { value: '480', label: '480p' },
            ]}
            value={prefs.qualityCap}
            onChange={(v) => set('qualityCap', v as Prefs['qualityCap'])}
          />
          <ToggleRow label="Autoplay next episode" sub="Roll straight into the next one" value={prefs.autoplayNext} onChange={(v) => set('autoplayNext', v)} />
          <ToggleRow label="Auto-skip intros" sub="When skip markers are available" value={prefs.autoSkipIntro} onChange={(v) => set('autoSkipIntro', v)} />
          <ToggleRow label="Auto-skip outros" value={prefs.autoSkipOutro} onChange={(v) => set('autoSkipOutro', v)} />
          <ToggleRow label="Blur episode thumbnails" sub="Hide spoilers until an episode is watched" value={prefs.spoilerThumbs} onChange={(v) => set('spoilerThumbs', v)} last />
        </Section>

        <Section icon="text" title="Subtitles" tint={colors.violet}>
          <ChoiceRow
            label="Size"
            options={[
              { value: 'small', label: 'Small' },
              { value: 'medium', label: 'Medium' },
              { value: 'large', label: 'Large' },
              { value: 'xl', label: 'Extra large' },
            ]}
            value={prefs.subSize}
            onChange={(v) => set('subSize', v as Prefs['subSize'])}
          />
          <ChoiceRow
            label="Background"
            sub="Behind the caption text"
            options={[
              { value: 'off', label: 'Off' },
              { value: 'soft', label: 'Soft' },
              { value: 'solid', label: 'Solid' },
            ]}
            value={prefs.subBackground}
            onChange={(v) => set('subBackground', v as Prefs['subBackground'])}
          />
          <ChoiceRow
            label="Position"
            sub="How far captions sit off the bottom"
            options={[
              { value: 'low', label: 'Low' },
              { value: 'medium', label: 'Middle' },
              { value: 'high', label: 'High' },
            ]}
            value={prefs.subPosition}
            onChange={(v) => set('subPosition', v as Prefs['subPosition'])}
          />
          <StepperRow
            label="Sync offset"
            sub="Push captions later or pull them earlier"
            value={prefs.subDelay}
            onChange={(v) => set('subDelay', clampDelay(v))}
            step={SUB_DELAY_STEP}
            min={-SUB_DELAY_LIMIT}
            max={SUB_DELAY_LIMIT}
            format={delayLabel}
            last
          />
        </Section>

        <Section icon="sparkles" title="Interface" tint={colors.info}>
          <ToggleRow label="Reduce motion" sub="Calmer transitions, no drifting art" value={prefs.reduceMotion} onChange={(v) => set('reduceMotion', v)} />
          <ToggleRow label="Haptic feedback" sub="Tiny taps on buttons — devices only" value={prefs.haptics} onChange={(v) => set('haptics', v)} />
          <ToggleRow label="Tab bar labels" sub="Show names under the tab icons" value={prefs.tabLabels} onChange={(v) => set('tabLabels', v)} last />
        </Section>

        <Section icon="download" title="Downloads" tint={colors.success}>
          <ChoiceRow
            label="Saved episode audio"
            sub="Default for new downloads — switch anytime in the episode list"
            options={[
              { value: 'sub', label: 'Sub' },
              { value: 'dub', label: 'Dub' },
            ]}
            value={prefs.downloadAudio}
            onChange={(v) => set('downloadAudio', v as Prefs['downloadAudio'])}
            last
          />
        </Section>

        <Section icon="server" title="Data & storage" tint={colors.warning}>
          <NavRow
            label="Watch statistics"
            sub="Episodes, hours and genres tracked on this device"
            icon="stats-chart"
            onPress={() => router.push('/stats')}
          />
          <DangerRow icon="layers-outline" label="Clear caches" sub="Artwork and API responses — lists stay intact" cta="Clear" action={clearCaches} />
          <DangerRow icon="eye-off-outline" label="Reset watched history" sub="Every episode marked watched is forgotten" cta="Reset" action={watched.clearAll} />
          <DangerRow icon="bookmark-outline" label="Clear My List" sub={`Remove all ${myList.items.length} saved titles`} cta="Clear" action={myList.clearAll} />
          <DangerRow icon="play-outline" label="Clear continue watching" sub="Forget every resume position" cta="Clear" action={clearAllPositions} />
          <DangerRow icon="refresh-circle-outline" label="Reset all settings" sub="Back to the original Tsuki look and behavior" cta="Reset" action={reset} last />
        </Section>

        <View style={styles.card}>
          <View style={styles.connRow}>
            {connected ? (
              <PulseDot color={colors.success} size={9} />
            ) : (
              <View style={[styles.dot, { backgroundColor: dotColor }]} />
            )}
            <View style={styles.rowText}>
              <Text style={styles.cardTitle}>Direct connection</Text>
              <Text style={styles.rowSub}>{statusLabel}</Text>
            </View>
            <GlassButton icon="refresh" label="Refresh connection" size={34} onPress={() => health.refetch()} />
          </View>
          <Text style={styles.mono}>graphql.anilist.co · no companion server</Text>
          {!!health.data?.meta?.sources?.length && (
            <View style={styles.sources}>
              {health.data.meta.sources.map((s) => (
                <View key={s} style={styles.sourceChip}>
                  <Text style={styles.sourceText}>{s}</Text>
                </View>
              ))}
            </View>
          )}
        </View>

        <View style={styles.card}>
          <View style={styles.connRow}>
            <MoonMark size={28} />
            <View style={styles.rowText}>
              <Text style={styles.aboutTitle}>Tsuki</Text>
              <Text style={styles.rowSub}>Version {version} · Expo SDK 58</Text>
            </View>
          </View>
          <Text style={styles.cardBody}>
            Anime art and metadata are fetched live from AniList, enriched by MyAnimeList when
            reachable. Everything runs on-device — no companion server needed.
          </Text>
        </View>

        <Text style={styles.note}>Your preferences live on this device and apply instantly.</Text>
      </ScrollView>
    </View>
  );
}

const makeStyles = (colors: Palette) => ({
  root: {
    flex: 1,
    backgroundColor: colors.bg,
  },
  content: {
    paddingHorizontal: gutter,
    gap: 14,
    paddingBottom: 130,
  },
  card: {
    backgroundColor: colors.surface,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: colors.hairline,
    paddingHorizontal: 16,
    paddingVertical: 14,
    gap: 2,
  },
  sectionHead: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 9,
    marginBottom: 6,
  },
  sectionIcon: {
    width: 26,
    height: 26,
    borderRadius: 13,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
  },
  sectionTitle: {
    fontFamily: font.semi,
    fontSize: 10.5,
    letterSpacing: 1.5,
    textTransform: 'uppercase' as const,
    color: colors.textFaint,
  },
  studioCard: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 13,
    backgroundColor: colors.surface,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: colors.accentBorder,
    padding: 16,
    overflow: 'hidden' as const,
  },
  studioGlow: {
    ...StyleSheet.absoluteFill,
  },
  studioIcon: {
    width: 46,
    height: 46,
    borderRadius: 15,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
  },
  studioTitle: {
    fontFamily: font.displayBold,
    fontSize: 16,
    color: colors.text,
    letterSpacing: -0.2,
  },
  studioDots: {
    flexDirection: 'row' as const,
    gap: 4,
  },
  studioDot: {
    width: 13,
    height: 13,
    borderRadius: 7,
    borderWidth: 1,
    borderColor: colors.hairlineHi,
  },
  row: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 12,
    paddingVertical: 10,
    minHeight: 48,
  },
  rowDivider: {
    borderBottomWidth: 1,
    borderBottomColor: colors.hairline,
  },
  rowText: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  rowLabel: {
    fontFamily: font.semi,
    fontSize: 13,
    color: colors.text,
  },
  rowSub: {
    fontFamily: font.regular,
    fontSize: 10.5,
    lineHeight: 15,
    color: colors.textFaint,
  },
  choiceRow: {
    paddingVertical: 10,
    gap: 8,
  },
  chips: {
    flexDirection: 'row' as const,
    flexWrap: 'wrap' as const,
    gap: 7,
  },
  chip: {
    paddingHorizontal: 13,
    height: 30,
    borderRadius: 999,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    backgroundColor: colors.surfaceHi,
    borderWidth: 1,
    borderColor: colors.hairline,
  },
  chipActive: {
    backgroundColor: colors.accentSoft,
    borderColor: colors.accentBorder,
  },
  chipText: {
    fontFamily: font.semi,
    fontSize: 11,
    color: colors.textDim,
  },
  chipTextActive: {
    color: colors.accentHi,
  },
  dangerIcon: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    backgroundColor: colors.surfaceHi,
  },
  dangerBtn: {
    paddingHorizontal: 13,
    height: 30,
    borderRadius: 999,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    backgroundColor: colors.surfaceHi,
    borderWidth: 1,
    borderColor: colors.hairline,
  },
  dangerBtnText: {
    fontFamily: font.semi,
    fontSize: 11,
    color: colors.textDim,
  },
  connRow: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 12,
    paddingVertical: 4,
  },
  dot: {
    width: 9,
    height: 9,
    borderRadius: 5,
  },
  cardTitle: {
    fontFamily: font.semi,
    fontSize: 14.5,
    color: colors.text,
  },
  mono: {
    marginTop: 8,
    fontFamily: 'Courier',
    fontSize: 11,
    color: colors.textFaint,
  },
  sources: {
    flexDirection: 'row' as const,
    flexWrap: 'wrap' as const,
    gap: 7,
    marginTop: 10,
  },
  sourceChip: {
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 999,
    backgroundColor: colors.bgElevated,
    borderWidth: 1,
    borderColor: colors.hairline,
  },
  sourceText: {
    fontFamily: font.medium,
    fontSize: 10.5,
    color: colors.textDim,
  },
  aboutTitle: {
    fontFamily: font.displayBold,
    fontSize: 18,
    color: colors.text,
    letterSpacing: -0.2,
  },
  cardBody: {
    marginTop: 8,
    fontFamily: font.regular,
    fontSize: 12.5,
    lineHeight: 18.5,
    color: colors.textDim,
  },
  note: {
    marginTop: 4,
    textAlign: 'center' as const,
    fontFamily: font.regular,
    fontSize: 11.5,
    color: colors.textFaint,
  },
});