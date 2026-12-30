import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { PermissionsAndroid, Platform, StyleSheet } from 'react-native';
import { useEventListener } from 'expo';
import { isPictureInPictureSupported, useVideoPlayer, VideoView } from 'expo-video';
import { PlayerChrome } from './PlayerChrome';
import type { PlayerEngine, PlayerSession } from './types';

interface Props {
  uri: string | null;
  headers?: Record<string, string>;
  offline: boolean;
  fatalError?: string | null;
  session: PlayerSession;
}

let askedNotifications = false;

/** Remounting on a source swap keeps engine state honest without a reset effect. */
export function PlayerStage(props: Props) {
  return <NativeStage key={props.uri ?? 'empty'} {...props} />;
}

function NativeStage({ uri, headers, offline, fatalError, session }: Props) {
  const viewRef = useRef<VideoView>(null);
  const seekedRef = useRef(false);
  const lastTickRef = useRef(0);
  const [state, setState] = useState({
    status: 'loading' as PlayerEngine['status'],
    error: null as string | null,
    playing: false,
    buffering: false,
    currentTime: 0,
    duration: 0,
    buffered: 0,
    rate: 1,
    muted: false,
  });

  const source = useMemo(
    () =>
      uri
        ? {
            uri,
            headers: offline ? undefined : headers,
            // Saved files play through a local HLS playlist; a raw .ts fallback stays progressive.
            contentType: offline && !uri.endsWith('.m3u8') ? undefined : ('hls' as const),
          }
        : null,
    [uri, headers, offline]
  );

  const player = useVideoPlayer(source, (p) => {
    p.timeUpdateEventInterval = 0.25;
    p.loop = false;
    p.keepScreenOnWhilePlaying = true;
    p.staysActiveInBackground = true;
    p.showNowPlayingNotification = true;
    p.audioMixingMode = 'doNotMix';
    p.bufferOptions = { waitsToMinimizeStalling: true, minBufferForPlayback: 2, preferredForwardBufferDuration: 30 };
    p.play();
  });

  useEventListener(player, 'statusChange', ({ status, error }) => {
    if (status === 'error') {
      setState((s) => ({ ...s, status: 'error', error: error?.message ?? 'The stream could not be played.' }));
      return;
    }
    if (status === 'readyToPlay') {
      if (!seekedRef.current) {
        seekedRef.current = true;
        if (session.startAt > 0) player.currentTime = session.startAt;
        player.play();
      }
      setState((s) => ({ ...s, status: 'ready', error: null, duration: player.duration || 0, buffering: false }));
      return;
    }
    setState((s) => ({ ...s, status: 'loading' }));
  });

  useEventListener(player, 'playingChange', ({ isPlaying }) => {
    lastTickRef.current = Date.now();
    setState((s) => ({ ...s, playing: isPlaying, buffering: false }));
  });

  useEventListener(player, 'timeUpdate', ({ currentTime, bufferedPosition }) => {
    lastTickRef.current = Date.now();
    setState((s) =>
      s.buffering === false && Math.abs(s.currentTime - currentTime) < 0.05 && Math.abs(s.buffered - bufferedPosition) < 0.05
        ? s
        : { ...s, currentTime, buffered: bufferedPosition, buffering: false }
    );
  });

  useEventListener(player, 'sourceLoad', ({ duration }) => {
    setState((s) => ({ ...s, duration }));
  });

  useEventListener(player, 'playbackRateChange', ({ playbackRate }) => {
    setState((s) => ({ ...s, rate: playbackRate }));
  });

  useEventListener(player, 'mutedChange', ({ muted }) => {
    setState((s) => ({ ...s, muted }));
  });

  // The now-playing notification is silent on Android 13+ until this is granted.
  useEffect(() => {
    if (askedNotifications || Platform.OS !== 'android' || Number(Platform.Version) < 33) return;
    askedNotifications = true;
    void PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS).catch(() => {});
  }, []);

  // expo-video exposes no buffering flag; a stalled clock while playing is the signal.
  useEffect(() => {
    if (!state.playing) return;
    const timer = setInterval(() => {
      const stalled = Date.now() - lastTickRef.current > 1100;
      setState((s) => (s.buffering === stalled ? s : { ...s, buffering: stalled }));
    }, 700);
    return () => clearInterval(timer);
  }, [state.playing]);

  const engine = useMemo<PlayerEngine>(
    () => ({
      ...state,
      status: fatalError ? 'error' : state.status,
      error: fatalError ?? state.error,
      play: () => player.play(),
      pause: () => player.pause(),
      toggle: () => (player.playing ? player.pause() : player.play()),
      seek: (seconds) => {
        player.currentTime = Math.max(0, seconds);
        lastTickRef.current = Date.now();
      },
      seekBy: (delta) => {
        player.seekBy(delta);
        lastTickRef.current = Date.now();
      },
      setRate: (rate) => {
        player.playbackRate = rate;
        player.preservesPitch = true;
      },
      toggleMute: () => {
        player.muted = !player.muted;
      },
      canPip: isPictureInPictureSupported(),
      enterPip: () => {
        viewRef.current?.startPictureInPicture().catch(() => {});
      },
    }),
    [player, state, fatalError]
  );

  const onBack = useCallback(() => {
    player.pause();
    session.onBack();
  }, [player, session]);

  return (
    <PlayerChrome engine={engine} session={{ ...session, onBack }}>
      <VideoView
        ref={viewRef}
        player={player}
        style={StyleSheet.absoluteFill}
        nativeControls={false}
        contentFit="contain"
        allowsPictureInPicture
        surfaceType="surfaceView"
      />
    </PlayerChrome>
  );
}