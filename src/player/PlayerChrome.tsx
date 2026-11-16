import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { ActivityIndicator, Platform, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import Animated, { FadeIn, FadeInUp, FadeOut } from 'react-native-reanimated';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { font, rgba, type Palette } from '../theme';
import { usePrefs, usePlayerStyles } from '../store/prefs';
import { haptic } from '../utils/haptics';
import { formatClock, type PlayerEngine, type PlayerSession } from './types';
import { captionAt, captionMetrics } from './subtitles';

const HIDE_MS = 3800;
const RATES = [0.5, 0.75, 1, 1.25, 1.5, 2];
type SheetKind = 'rate' | 'quality' | null;

export function PlayerChrome({
  engine,
  session,
  children,
}: {
  engine: PlayerEngine;
  session: PlayerSession;
  children: ReactNode;
}) {
  const { playerColors: colors, prefs } = usePrefs();
  const styles = usePlayerStyles(makeStyles);
  const { width, height } = useWindowDimensions();
  const landscape = width > height;
  const [visible, setVisible] = useState(true);
  const [sheet, setSheet] = useState<SheetKind>(null);
  const [scrub, setScrub] = useState<number | null>(null);
  const [subsOn, setSubsOn] = useState(true);
  const [ripple, setRipple] = useState<{ key: number; side: 'left' | 'right' } | null>(null);
  const [trackW, setTrackW] = useState(0);
  const hideTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastTap = useRef<{ at: number; side: 'left' | 'right' } | null>(null);
  const reported = useRef(0);
  const ended = useRef(false);
  const rateApplied = useRef(false);
  const lastAutoSkip = useRef<number | null>(null);

  const armHide = useCallback(() => {
    if (hideTimer.current) clearTimeout(hideTimer.current);
    hideTimer.current = setTimeout(() => setVisible(false), HIDE_MS);
  }, []);

  const reveal = useCallback(() => {
    setVisible(true);
    armHide();
  }, [armHide]);

  useEffect(() => {
    if (visible && engine.playing && !sheet) armHide();
    else if (hideTimer.current) clearTimeout(hideTimer.current);
    return () => {
      if (hideTimer.current) clearTimeout(hideTimer.current);
    };
  }, [visible, engine.playing, sheet, armHide]);

  // Persist progress on a slow cadence so scrubbing never thrashes storage.
  useEffect(() => {
    if (engine.duration <= 0) return;
    if (Math.abs(engine.currentTime - reported.current) < 5) return;
    reported.current = engine.currentTime;
    session.onProgress(engine.currentTime, engine.duration);
    if (!ended.current && engine.currentTime >= engine.duration - 1.5) {
      ended.current = true;
      session.onEnded();
    }
  }, [engine.currentTime, engine.duration, session]);

  useEffect(() => {
    ended.current = false;
    reported.current = 0;
    rateApplied.current = false;
    lastAutoSkip.current = null;
  }, [session.episode]);

  const time = scrub ?? engine.currentTime;
  const duration = engine.duration;
  const frac = duration > 0 ? Math.min(1, Math.max(0, time / duration)) : 0;
  const bufFrac = duration > 0 ? Math.min(1, engine.buffered / duration) : 0;

  const tapSurface = useCallback(
    (x: number) => {
      const side: 'left' | 'right' = x < width / 2 ? 'left' : 'right';
      const now = Date.now();
      if (lastTap.current && now - lastTap.current.at < 320 && lastTap.current.side === side) {
        lastTap.current = null;
        engine.seekBy(side === 'left' ? -prefs.seekSeconds : prefs.seekSeconds);
        setRipple({ key: now, side });
        haptic('light');
        setTimeout(() => setRipple(null), 520);
        reveal();
        return;
      }
      lastTap.current = { at: now, side };
      if (visible && !sheet) {
        setVisible(false);
      } else {
        setSheet(null);
        reveal();
      }
    },
    [engine, prefs.seekSeconds, reveal, sheet, visible, width]
  );

  const beginScrub = useCallback(
    (x: number) => {
      if (trackW <= 0 || duration <= 0) return;
      setScrub(Math.min(duration, Math.max(0, (x / trackW) * duration)));
      if (hideTimer.current) clearTimeout(hideTimer.current);
    },
    [duration, trackW]
  );
  const moveScrub = useCallback(
    (x: number) => {
      if (trackW <= 0 || duration <= 0) return;
      setScrub(Math.min(duration, Math.max(0, (x / trackW) * duration)));
    },
    [duration, trackW]
  );
  const endScrub = useCallback(() => {
    if (scrub != null) {
      engine.seek(scrub);
      haptic('light');
    }
    setScrub(null);
    reveal();
  }, [engine, reveal, scrub]);

  const skip = useCallback(
    (span: { start: number; end: number }) => {
      engine.seek(Math.min(span.end + 0.4, Math.max(0, duration - 1)));
      haptic('medium');
      reveal();
    },
    [duration, engine, reveal]
  );

  const activeSkip = useMemo(() => {
    if (session.intro && time >= session.intro.start && time < session.intro.end - 2) {
      return { label: 'Skip Intro', span: session.intro };
    }
    if (session.outro && time >= session.outro.start && time < session.outro.end - 2) {
      return { label: 'Skip Outro', span: session.outro };
    }
    return null;
  }, [session.intro, session.outro, time]);

  const caption = subsOn ? captionAt(session.subtitleCues, time, prefs.subDelay) : null;
  const captionBox = captionMetrics(
    { size: prefs.subSize, background: prefs.subBackground, position: prefs.subPosition, delay: prefs.subDelay },
    {
      fontSize: landscape ? 19 : 15,
      lineHeight: landscape ? 26 : 21,
      bottom: visible ? (landscape ? 116 : 138) : 34,
    }
  );

  useEffect(() => {
    if (engine.status === 'ready' && !rateApplied.current && prefs.defaultSpeed !== 1) {
      rateApplied.current = true;
      engine.setRate(prefs.defaultSpeed);
    }
  }, [engine, prefs.defaultSpeed]);

  useEffect(() => {
    if (!activeSkip || engine.status !== 'ready') return;
    const auto =
      (activeSkip.label === 'Skip Intro' && prefs.autoSkipIntro) ||
      (activeSkip.label === 'Skip Outro' && prefs.autoSkipOutro);
    if (auto && lastAutoSkip.current !== activeSkip.span.start) {
      lastAutoSkip.current = activeSkip.span.start;
      skip(activeSkip.span);
    }
  }, [activeSkip, engine.status, prefs.autoSkipIntro, prefs.autoSkipOutro, skip]);

  // Desktop keyboard shortcuts mirror the on-screen controls.
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined') return;
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;
      if (e.key === ' ' || e.key === 'k') {
        e.preventDefault();
        engine.toggle();
        reveal();
      } else if (e.key === 'ArrowRight') {
        engine.seekBy(e.shiftKey ? 30 : prefs.seekSeconds);
        reveal();
      } else if (e.key === 'ArrowLeft') {
        engine.seekBy(e.shiftKey ? -30 : -prefs.seekSeconds);
        reveal();
      } else if (e.key === 'm') {
        engine.toggleMute();
        reveal();
      } else if (e.key === 'Escape') {
        setSheet(null);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [engine, prefs.seekSeconds, reveal]);

  const busy = engine.status === 'loading' || engine.buffering;
  const rateLabel = `${engine.rate}×`;
  const qualityLabel = session.qualities.find((q) => q.id === session.quality)?.label ?? 'Auto';
  const subLabel = session.subtitleCues.length ? (subsOn ? 'On' : 'Off') : 'None';

  return (
    <View style={styles.root}>
      {children}

      <Pressable
        accessibilityRole="button"
        accessibilityLabel={visible ? 'Hide player controls' : 'Show player controls'}
        style={StyleSheet.absoluteFill}
        onPress={(e) => tapSurface(e.nativeEvent.locationX)}
      />

      {!!session.poster && engine.status !== 'ready' && (
        <View style={StyleSheet.absoluteFill} pointerEvents="none">
          <Image source={{ uri: session.poster }} style={StyleSheet.absoluteFill} contentFit="cover" blurRadius={22} cachePolicy="memory-disk" />
          <View style={styles.posterVeil} />
        </View>
      )}

      {ripple && (
        <View
          key={ripple.key}
          style={[styles.rippleHalf, ripple.side === 'left' ? { left: 0 } : { right: 0 }]}
          pointerEvents="none"
        >
          <Animated.View entering={prefs.reduceMotion ? undefined : FadeIn.duration(140)} exiting={prefs.reduceMotion ? undefined : FadeOut.duration(260)} style={styles.rippleBubble}>
            <Ionicons name={ripple.side === 'left' ? 'play-back' : 'play-forward'} size={22} color={colors.white} />
            <Text style={styles.rippleText}>{prefs.seekSeconds}s</Text>
          </Animated.View>
        </View>
      )}

      {!!caption && engine.status === 'ready' && (
        <View style={[styles.captionWrap, { bottom: captionBox.bottom }]} pointerEvents="none">
          <View style={[styles.captionBox, { backgroundColor: captionBox.backgroundColor }]}>
            <Text style={[styles.captionText, { fontSize: captionBox.fontSize, lineHeight: captionBox.lineHeight }]}>
              {caption}
            </Text>
          </View>
        </View>
      )}

      {visible && engine.status === 'ready' && (
        <Animated.View entering={prefs.reduceMotion ? undefined : FadeIn.duration(180)} exiting={prefs.reduceMotion ? undefined : FadeOut.duration(200)} style={styles.centerRow} pointerEvents="box-none">
          <ControlButton icon="play-back" label={`Back ${prefs.seekSeconds} seconds`} size={44} iconSize={22} onPress={() => { engine.seekBy(-prefs.seekSeconds); haptic('light'); reveal(); }} />
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={engine.playing ? 'Pause' : 'Play'}
            testID="player-toggle"
            onPress={() => { engine.toggle(); haptic('medium'); reveal(); }}
            style={({ pressed }) => [styles.bigToggle, pressed && { transform: [{ scale: 0.94 }] }]}
          >
            <LinearGradient colors={[colors.accentHi, colors.accent]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill} />
            <Ionicons name={engine.playing ? 'pause' : 'play'} size={30} color={colors.white} style={engine.playing ? undefined : { marginLeft: 3 }} />
          </Pressable>
          <ControlButton icon="play-forward" label={`Forward ${prefs.seekSeconds} seconds`} size={44} iconSize={22} onPress={() => { engine.seekBy(prefs.seekSeconds); haptic('light'); reveal(); }} />
        </Animated.View>
      )}

      {visible && (
        <Animated.View entering={prefs.reduceMotion ? undefined : FadeIn.duration(180)} exiting={prefs.reduceMotion ? undefined : FadeOut.duration(200)} style={styles.topWrap} pointerEvents="box-none">
          <LinearGradient colors={['rgba(4,4,8,0.86)', 'rgba(4,4,8,0)']} style={styles.topScrim} pointerEvents="none" />
          <View style={styles.topRow}>
            <ControlButton icon="chevron-back" label="Close player" size={38} onPress={session.onBack} />
            <View style={styles.titleBlock}>
              <Text style={styles.titleAnime} numberOfLines={1}>{session.animeTitle}</Text>
              <Text style={styles.titleEp} numberOfLines={1}>
                EP {session.episode}
                {session.episodeTitle ? ` · ${session.episodeTitle}` : ''}
              </Text>
            </View>
            {session.offline ? (
              <View style={styles.offlineChip}>
                <Ionicons name="download" size={10} color={colors.success} />
                <Text style={styles.offlineText}>Offline</Text>
              </View>
            ) : (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`Switch to ${session.streamType === 'sub' ? 'dub' : 'sub'}`}
                testID="player-audio-toggle"
                onPress={() => { session.onStreamType(session.streamType === 'sub' ? 'dub' : 'sub'); haptic('light'); reveal(); }}
                style={({ pressed }) => [styles.typeChip, pressed && { opacity: 0.7 }]}
              >
                <Ionicons name="language" size={11} color={colors.violet} />
                <Text style={styles.typeText}>{session.streamType.toUpperCase()}</Text>
              </Pressable>
            )}
            <ControlButton
              icon={session.downloadBusy ? 'hourglass-outline' : 'download-outline'}
              label={session.downloadLabel}
              size={38}
              onPress={() => { session.onDownload(); haptic('light'); reveal(); }}
            />
            {engine.canPip && (
              <ControlButton icon="browsers-outline" label="Picture in picture" size={38} onPress={() => { engine.enterPip?.(); haptic('light'); }} />
            )}
          </View>
        </Animated.View>
      )}

      {!!activeSkip && engine.status === 'ready' && (
        <Animated.View
          entering={prefs.reduceMotion ? undefined : FadeInUp.duration(260)}
          exiting={prefs.reduceMotion ? undefined : FadeOut.duration(180)}
          style={[styles.skipWrap, { bottom: visible ? (landscape ? 108 : 130) : 26 }]}
          pointerEvents="box-none"
        >
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={activeSkip.label}
            testID="player-skip"
            onPress={() => skip(activeSkip.span)}
            style={({ pressed }) => [styles.skipBtn, pressed && { opacity: 0.82, transform: [{ scale: 0.97 }] }]}
          >
            <Text style={styles.skipText}>{activeSkip.label}</Text>
            <Ionicons name="play-skip-forward" size={13} color={colors.black} />
          </Pressable>
        </Animated.View>
      )}

      {visible && (
        <Animated.View entering={prefs.reduceMotion ? undefined : FadeIn.duration(180)} exiting={prefs.reduceMotion ? undefined : FadeOut.duration(200)} style={styles.bottomWrap} pointerEvents="box-none">
          <LinearGradient colors={['rgba(4,4,8,0)', 'rgba(4,4,8,0.82)', 'rgba(4,4,8,0.95)']} locations={[0, 0.5, 1]} style={styles.bottomScrim} pointerEvents="none" />
          <View style={styles.bottomInner}>
            <View style={styles.timeRow}>
              <Text style={styles.timeNow} testID="player-time">{formatClock(time)}</Text>
              <View style={styles.liveDot} />
              <Text style={styles.timeTotal}>{formatClock(duration)}</Text>
              <View style={{ flex: 1 }} />
              {busy && <Text style={styles.bufferText}>Buffering…</Text>}
            </View>

            <View
              accessibilityRole="adjustable"
              accessibilityLabel="Seek"
              testID="player-seek"
              style={styles.trackHit}
              onLayout={(e) => setTrackW(e.nativeEvent.layout.width)}
              onStartShouldSetResponder={() => true}
              onMoveShouldSetResponder={() => true}
              onResponderTerminationRequest={() => false}
              onResponderGrant={(e) => beginScrub(e.nativeEvent.locationX)}
              onResponderMove={(e) => moveScrub(e.nativeEvent.locationX)}
              onResponderRelease={endScrub}
              onResponderTerminate={() => setScrub(null)}
            >
              <View style={styles.track} pointerEvents="none">
                <View style={[styles.trackBuffer, { width: `${bufFrac * 100}%` }]} />
                <LinearGradient
                  colors={[colors.violet, colors.accentHi]}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 0 }}
                  style={[styles.trackFill, { width: `${frac * 100}%` }]}
                />
              </View>
              <View style={[styles.thumb, { left: `${frac * 100}%` }, scrub != null && styles.thumbActive]} pointerEvents="none" />
            </View>

            <View style={styles.toolRow}>
              <ToolChip icon="speedometer-outline" label={rateLabel} accessibilityLabel="Playback speed" onPress={() => { setSheet(sheet === 'rate' ? null : 'rate'); haptic('light'); }} active={sheet === 'rate'} />
              {!session.offline && session.qualities.length > 1 && (
                <ToolChip icon="videocam-outline" label={qualityLabel} accessibilityLabel="Video quality" onPress={() => { setSheet(sheet === 'quality' ? null : 'quality'); haptic('light'); }} active={sheet === 'quality'} />
              )}
              <ToolChip
                icon="chatbox-ellipses-outline"
                label={subLabel}
                accessibilityLabel="Subtitles"
                onPress={() => {
                  if (!session.subtitleCues.length) return;
                  setSubsOn((v) => !v);
                  haptic('light');
                  reveal();
                }}
                active={subsOn && session.subtitleCues.length > 0}
                dim={!session.subtitleCues.length}
              />
              <ToolChip icon={engine.muted ? 'volume-mute' : 'volume-high'} label="" accessibilityLabel={engine.muted ? 'Unmute' : 'Mute'} onPress={() => { engine.toggleMute(); haptic('light'); reveal(); }} active={engine.muted} />
              <View style={{ flex: 1 }} />
              {session.hasNext && (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Next episode"
                  testID="player-next"
                  onPress={() => { session.onNext(); haptic('medium'); }}
                  style={({ pressed }) => [styles.nextBtn, pressed && { opacity: 0.82 }]}
                >
                  <Text style={styles.nextText}>Next EP</Text>
                  <Ionicons name="play-skip-forward" size={13} color={colors.white} />
                </Pressable>
              )}
            </View>
          </View>
        </Animated.View>
      )}

      {sheet && (
        <Animated.View entering={prefs.reduceMotion ? undefined : FadeInUp.duration(240).springify().damping(22)} exiting={prefs.reduceMotion ? undefined : FadeOut.duration(160)} style={styles.sheetWrap}>
          <View style={styles.sheet}>
            <Text style={styles.sheetTitle}>
              {sheet === 'rate' ? 'Playback speed' : 'Video quality'}
            </Text>
            <ScrollView style={styles.sheetScroll} showsVerticalScrollIndicator={false}>
              {sheet === 'rate' &&
                RATES.map((r) => (
                  <SheetRow
                    key={r}
                    label={r === 1 ? 'Normal' : `${r}×`}
                    selected={engine.rate === r}
                    onPress={() => { engine.setRate(r); setSheet(null); haptic('light'); reveal(); }}
                  />
                ))}
              {sheet === 'quality' &&
                session.qualities.map((q) => (
                  <SheetRow
                    key={q.id}
                    label={q.label}
                    hint={q.height ? `${q.height}p` : undefined}
                    selected={session.quality === q.id}
                    onPress={() => { session.onQuality(q.id); setSheet(null); haptic('medium'); reveal(); }}
                  />
                ))}
            </ScrollView>
            <Pressable accessibilityRole="button" accessibilityLabel="Close settings" style={styles.sheetClose} onPress={() => { setSheet(null); reveal(); }}>
              <Text style={styles.sheetCloseText}>Done</Text>
            </Pressable>
          </View>
        </Animated.View>
      )}

      {engine.status === 'loading' && (
        <View style={styles.stateWrap} pointerEvents="none">
          <ActivityIndicator size="large" color={colors.accentHi} />
          <Text style={styles.stateTitle}>Finding the stream…</Text>
          <Text style={styles.stateSub}>EP {session.episode} · {session.streamType.toUpperCase()}</Text>
        </View>
      )}

      {engine.status === 'error' && (
        <View style={styles.stateWrap}>
          <View style={styles.errorCard}>
            <View style={styles.errorIcon}>
              <Ionicons name="cloud-offline-outline" size={22} color={colors.danger} />
            </View>
            <Text style={styles.errorTitle}>Playback unavailable</Text>
            <Text style={styles.errorText}>{engine.error ?? 'This source did not respond.'}</Text>
            <View style={styles.errorActions}>
              <Pressable accessibilityRole="button" accessibilityLabel="Retry playback" testID="player-retry" style={({ pressed }) => [styles.errorPrimary, pressed && { opacity: 0.85 }]} onPress={session.onRetry}>
                <Ionicons name="refresh" size={14} color={colors.black} />
                <Text style={styles.errorPrimaryText}>Try again</Text>
              </Pressable>
              {!session.offline && (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`Try ${session.streamType === 'sub' ? 'dub' : 'sub'}`}
                  style={({ pressed }) => [styles.errorGhost, pressed && { opacity: 0.75 }]}
                  onPress={() => session.onStreamType(session.streamType === 'sub' ? 'dub' : 'sub')}
                >
                  <Text style={styles.errorGhostText}>Try {session.streamType === 'sub' ? 'DUB' : 'SUB'}</Text>
                </Pressable>
              )}
            </View>
            <Pressable accessibilityRole="button" accessibilityLabel="Back to details" style={styles.errorBack} onPress={session.onBack}>
              <Text style={styles.errorBackText}>Back to details</Text>
            </Pressable>
          </View>
        </View>
      )}
    </View>
  );
}

function ControlButton({
  icon,
  label,
  size,
  iconSize = 17,
  onPress,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  size: number;
  iconSize?: number;
  onPress: () => void;
}) {
  const { playerColors: colors } = usePrefs();
  const styles = usePlayerStyles(makeStyles);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={({ pressed }) => [styles.ctrlBtn, { width: size, height: size, borderRadius: size / 2 }, pressed && { opacity: 0.7, transform: [{ scale: 0.93 }] }]}
    >
      <Ionicons name={icon} size={iconSize} color={colors.white} />
    </Pressable>
  );
}

function ToolChip({
  icon,
  label,
  accessibilityLabel,
  onPress,
  active,
  dim,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  accessibilityLabel: string;
  onPress: () => void;
  active?: boolean;
  dim?: boolean;
}) {
  const { playerColors: colors } = usePrefs();
  const styles = usePlayerStyles(makeStyles);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      onPress={onPress}
      style={({ pressed }) => [styles.toolChip, active && styles.toolChipActive, dim && { opacity: 0.45 }, pressed && { opacity: 0.7 }]}
    >
      <Ionicons name={icon} size={13} color={active ? colors.accentHi : colors.white} />
      {!!label && <Text style={[styles.toolText, active && { color: colors.accentHi }]}>{label}</Text>}
    </Pressable>
  );
}

function SheetRow({ label, hint, selected, onPress }: { label: string; hint?: string; selected: boolean; onPress: () => void }) {
  const { playerColors: colors } = usePrefs();
  const styles = usePlayerStyles(makeStyles);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected }}
      onPress={onPress}
      style={({ pressed }) => [styles.sheetRow, selected && styles.sheetRowActive, pressed && { opacity: 0.75 }]}
    >
      <Text style={[styles.sheetRowText, selected && { color: colors.accentHi }]}>{label}</Text>
      {!!hint && <Text style={styles.sheetRowHint}>{hint}</Text>}
      {selected && <Ionicons name="checkmark" size={14} color={colors.accentHi} />}
    </Pressable>
  );
}

const makeStyles = (colors: Palette) => ({
  root: {
    flex: 1,
    backgroundColor: '#000',
    overflow: 'hidden' as const,
  },
  posterVeil: {
    ...StyleSheet.absoluteFill,
    backgroundColor: 'rgba(4,4,8,0.72)',
  },
  rippleHalf: {
    position: 'absolute' as const,
    top: 0,
    bottom: 0,
    width: '50%',
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    backgroundColor: 'rgba(255,255,255,0.05)',
  },
  rippleBubble: {
    alignItems: 'center' as const,
    gap: 3,
    paddingHorizontal: 18,
    paddingVertical: 13,
    borderRadius: 999,
    backgroundColor: 'rgba(10,10,16,0.6)',
  },
  rippleText: {
    fontFamily: font.semi,
    fontSize: 11,
    color: colors.white,
  },
  captionWrap: {
    position: 'absolute' as const,
    left: 24,
    right: 24,
    alignItems: 'center' as const,
  },
  captionBox: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 8,
    backgroundColor: 'rgba(4,4,8,0.62)',
    maxWidth: '100%',
  },
  captionText: {
    fontFamily: font.semi,
    fontSize: 15,
    lineHeight: 21,
    color: colors.white,
    textAlign: 'center' as const,
    textShadowColor: 'rgba(0,0,0,0.9)',
    textShadowRadius: 4,
    textShadowOffset: { width: 0, height: 1 },
  },
  centerRow: {
    ...StyleSheet.absoluteFill,
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    gap: 34,
  },
  bigToggle: {
    width: 68,
    height: 68,
    borderRadius: 34,
    overflow: 'hidden' as const,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    boxShadow: `0px 10px 30px ${rgba(colors.accent, 0.35)}`,
  },
  topWrap: {
    position: 'absolute' as const,
    top: 0,
    left: 0,
    right: 0,
    paddingTop: 14,
  },
  topScrim: {
    position: 'absolute' as const,
    top: 0,
    left: 0,
    right: 0,
    height: 120,
  },
  topRow: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 8,
    paddingHorizontal: 14,
  },
  titleBlock: {
    flex: 1,
    minWidth: 0,
    gap: 1,
  },
  titleAnime: {
    fontFamily: font.semi,
    fontSize: 13,
    color: colors.white,
    letterSpacing: 0.1,
  },
  titleEp: {
    fontFamily: font.medium,
    fontSize: 10.5,
    color: 'rgba(255,255,255,0.62)',
  },
  typeChip: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 4,
    height: 30,
    paddingHorizontal: 10,
    borderRadius: 999,
    backgroundColor: colors.violetSoft,
    borderWidth: 1,
    borderColor: colors.violetBorder,
  },
  typeText: {
    fontFamily: font.semi,
    fontSize: 10,
    letterSpacing: 0.7,
    color: colors.violet,
  },
  offlineChip: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 4,
    height: 30,
    paddingHorizontal: 10,
    borderRadius: 999,
    backgroundColor: colors.successSoft,
    borderWidth: 1,
    borderColor: colors.successBorder,
  },
  offlineText: {
    fontFamily: font.semi,
    fontSize: 10,
    color: colors.success,
  },
  ctrlBtn: {
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    backgroundColor: 'rgba(255,255,255,0.12)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.16)',
  },
  skipWrap: {
    position: 'absolute' as const,
    right: 16,
  },
  skipBtn: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 7,
    height: 38,
    paddingHorizontal: 16,
    borderRadius: 999,
    backgroundColor: colors.white,
    boxShadow: '0px 8px 22px rgba(0,0,0,0.45)',
  },
  skipText: {
    fontFamily: font.semi,
    fontSize: 12.5,
    color: colors.black,
    letterSpacing: 0.2,
  },
  bottomWrap: {
    position: 'absolute' as const,
    left: 0,
    right: 0,
    bottom: 0,
  },
  bottomScrim: {
    position: 'absolute' as const,
    left: 0,
    right: 0,
    bottom: 0,
    height: 190,
  },
  bottomInner: {
    paddingHorizontal: 16,
    paddingBottom: 16,
    gap: 4,
  },
  timeRow: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 7,
  },
  timeNow: {
    fontFamily: font.semi,
    fontSize: 11.5,
    color: colors.white,
    fontVariant: ['tabular-nums' as const],
  },
  liveDot: {
    width: 3,
    height: 3,
    borderRadius: 2,
    backgroundColor: 'rgba(255,255,255,0.4)',
  },
  timeTotal: {
    fontFamily: font.medium,
    fontSize: 11.5,
    color: 'rgba(255,255,255,0.55)',
    fontVariant: ['tabular-nums' as const],
  },
  bufferText: {
    fontFamily: font.medium,
    fontSize: 10,
    color: colors.accentHi,
    letterSpacing: 0.3,
  },
  trackHit: {
    height: 26,
    justifyContent: 'center' as const,
  },
  track: {
    height: 4,
    borderRadius: 2,
    backgroundColor: 'rgba(255,255,255,0.2)',
    overflow: 'hidden' as const,
  },
  trackBuffer: {
    position: 'absolute' as const,
    left: 0,
    top: 0,
    bottom: 0,
    backgroundColor: 'rgba(255,255,255,0.28)',
  },
  trackFill: {
    height: '100%',
    borderRadius: 2,
  },
  thumb: {
    position: 'absolute' as const,
    width: 12,
    height: 12,
    borderRadius: 6,
    marginLeft: -6,
    backgroundColor: colors.white,
    boxShadow: '0px 2px 8px rgba(0,0,0,0.6)',
  },
  thumbActive: {
    transform: [{ scale: 1.35 }],
  },
  toolRow: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 7,
    marginTop: 2,
  },
  toolChip: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 5,
    height: 32,
    paddingHorizontal: 11,
    borderRadius: 999,
    backgroundColor: 'rgba(255,255,255,0.1)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.14)',
  },
  toolChipActive: {
    backgroundColor: colors.accentSoft,
    borderColor: colors.accentBorder,
  },
  toolText: {
    fontFamily: font.semi,
    fontSize: 11,
    color: colors.white,
    letterSpacing: 0.2,
  },
  nextBtn: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 6,
    height: 32,
    paddingHorizontal: 13,
    borderRadius: 999,
    backgroundColor: 'rgba(255,255,255,0.14)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.2)',
  },
  nextText: {
    fontFamily: font.semi,
    fontSize: 11,
    color: colors.white,
  },
  sheetWrap: {
    position: 'absolute' as const,
    right: 14,
    bottom: 92,
    width: 216,
  },
  sheet: {
    borderRadius: 18,
    backgroundColor: 'rgba(14,14,22,0.96)',
    borderWidth: 1,
    borderColor: colors.hairlineHi,
    padding: 12,
    gap: 8,
    boxShadow: '0px 16px 40px rgba(0,0,0,0.6)',
  },
  sheetTitle: {
    fontFamily: font.semi,
    fontSize: 10,
    letterSpacing: 1.2,
    textTransform: 'uppercase' as const,
    color: colors.textFaint,
  },
  sheetScroll: {
    maxHeight: 210,
  },
  sheetRow: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 8,
    height: 38,
    paddingHorizontal: 11,
    borderRadius: 11,
  },
  sheetRowActive: {
    backgroundColor: colors.accentSoft,
  },
  sheetRowText: {
    flex: 1,
    fontFamily: font.medium,
    fontSize: 12.5,
    color: colors.text,
  },
  sheetRowHint: {
    fontFamily: font.regular,
    fontSize: 10,
    color: colors.textFaint,
  },
  sheetClose: {
    height: 34,
    borderRadius: 10,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    backgroundColor: colors.surfaceHi,
  },
  sheetCloseText: {
    fontFamily: font.semi,
    fontSize: 11.5,
    color: colors.textDim,
  },
  stateWrap: {
    ...StyleSheet.absoluteFill,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    gap: 10,
    paddingHorizontal: 28,
  },
  stateTitle: {
    fontFamily: font.semi,
    fontSize: 13.5,
    color: colors.white,
  },
  stateSub: {
    fontFamily: font.medium,
    fontSize: 10.5,
    letterSpacing: 0.6,
    color: 'rgba(255,255,255,0.5)',
  },
  errorCard: {
    width: '100%',
    maxWidth: 340,
    alignItems: 'center' as const,
    gap: 9,
    padding: 22,
    borderRadius: 22,
    backgroundColor: 'rgba(14,14,22,0.94)',
    borderWidth: 1,
    borderColor: colors.hairlineHi,
  },
  errorIcon: {
    width: 46,
    height: 46,
    borderRadius: 23,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    backgroundColor: colors.dangerSoft,
    marginBottom: 2,
  },
  errorTitle: {
    fontFamily: font.displayBold,
    fontSize: 16,
    color: colors.white,
  },
  errorText: {
    fontFamily: font.regular,
    fontSize: 12,
    lineHeight: 18,
    color: colors.textDim,
    textAlign: 'center' as const,
  },
  errorActions: {
    flexDirection: 'row' as const,
    gap: 8,
    marginTop: 6,
  },
  errorPrimary: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 6,
    height: 40,
    paddingHorizontal: 18,
    borderRadius: 999,
    backgroundColor: colors.white,
  },
  errorPrimaryText: {
    fontFamily: font.semi,
    fontSize: 12.5,
    color: colors.black,
  },
  errorGhost: {
    height: 40,
    paddingHorizontal: 16,
    borderRadius: 999,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    backgroundColor: colors.surfaceHi,
    borderWidth: 1,
    borderColor: colors.hairlineHi,
  },
  errorGhostText: {
    fontFamily: font.semi,
    fontSize: 12,
    color: colors.text,
    letterSpacing: 0.4,
  },
  errorBack: {
    marginTop: 2,
    paddingVertical: 6,
  },
  errorBackText: {
    fontFamily: font.medium,
    fontSize: 11.5,
    color: colors.textFaint,
  },
});