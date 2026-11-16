import { useCallback, useEffect, useMemo, useRef, useState, type ComponentRef } from 'react';
import { StyleSheet, View } from 'react-native';
import HlsJs, { ErrorDetails, ErrorTypes, Events } from 'hls.js';
import { PlayerChrome } from './PlayerChrome';
import type { PlayerEngine, PlayerSession } from './types';

interface Props {
  uri: string | null;
  headers?: Record<string, string>;
  offline: boolean;
  fatalError?: string | null;
  session: PlayerSession;
}

const initial = {
  status: 'loading' as PlayerEngine['status'],
  error: null as string | null,
  playing: false,
  buffering: false,
  currentTime: 0,
  duration: 0,
  buffered: 0,
  rate: 1,
  muted: false,
};

/** Browsers cannot attach the Referer this CDN demands, so a 403 here is expected, not a bug. */
const BROWSER_BLOCK =
  'This source only accepts requests from the Android app — browsers are not allowed to send the header it checks. Install the Tsuki APK to watch.';

let nativeHls: boolean | null = null;
function supportsNativeHls() {
  if (nativeHls === null) {
    nativeHls = Boolean(document.createElement('video').canPlayType('application/vnd.apple.mpegurl'));
  }
  return nativeHls;
}

/** Remounting on a source swap keeps engine state honest without a reset effect. */
export function PlayerStage(props: Props) {
  return <WebStage key={props.uri ?? 'empty'} {...props} />;
}

function WebStage({ uri, session, fatalError }: Props) {
  const hostRef = useRef<ComponentRef<typeof View>>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const hlsRef = useRef<HlsJs | null>(null);
  const seekedRef = useRef(false);
  const startAtRef = useRef(session.startAt);
  const [state, setState] = useState(initial);
  const isHls = !!uri && /\.m3u8(?:$|[?#])/i.test(uri);
  const useHlsJs = isHls && !supportsNativeHls();
  // eslint-disable-next-line import/no-named-as-default-member -- static helper, no typed named export
  const unsupported = useHlsJs && !HlsJs.isSupported();

  useEffect(() => {
    const host = hostRef.current as unknown as HTMLElement | null;
    if (!host) return;
    const el = document.createElement('video');
    el.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;object-fit:contain;background:#000';
    el.playsInline = true;
    el.setAttribute('playsinline', 'true');
    el.preload = 'auto';
    host.appendChild(el);
    videoRef.current = el;

    const onTime = () => {
      const buffered = el.buffered.length ? el.buffered.end(el.buffered.length - 1) : 0;
      setState((s) => ({ ...s, currentTime: el.currentTime, buffered, duration: Number.isFinite(el.duration) ? el.duration : 0 }));
    };
    const onPlay = () => setState((s) => ({ ...s, playing: true, buffering: false }));
    const onPause = () => setState((s) => ({ ...s, playing: false, buffering: false }));
    const onWaiting = () => setState((s) => ({ ...s, buffering: true }));
    const onPlaying = () => setState((s) => ({ ...s, buffering: false, status: 'ready' }));
    const onLoaded = () => {
      if (!seekedRef.current) {
        seekedRef.current = true;
        if (startAtRef.current > 0) el.currentTime = startAtRef.current;
      }
      setState((s) => ({ ...s, status: 'ready', duration: Number.isFinite(el.duration) ? el.duration : 0 }));
      void el.play().catch(() => {});
    };
    const onRate = () => setState((s) => ({ ...s, rate: el.playbackRate }));
    const onVolume = () => setState((s) => ({ ...s, muted: el.muted }));
    const onError = () => setState((s) => ({ ...s, status: 'error', error: BROWSER_BLOCK }));

    el.addEventListener('timeupdate', onTime);
    el.addEventListener('durationchange', onTime);
    el.addEventListener('progress', onTime);
    el.addEventListener('play', onPlay);
    el.addEventListener('pause', onPause);
    el.addEventListener('waiting', onWaiting);
    el.addEventListener('playing', onPlaying);
    el.addEventListener('loadedmetadata', onLoaded);
    el.addEventListener('ratechange', onRate);
    el.addEventListener('volumechange', onVolume);
    el.addEventListener('error', onError);

    if (uri && !unsupported) {
      if (!useHlsJs) {
        el.src = uri;
        el.load();
      } else {
        const hls = new HlsJs({ enableWorker: true, lowLatencyMode: false, backBufferLength: 60, maxBufferLength: 30 });
        hlsRef.current = hls;
        hls.attachMedia(el);
        hls.on(Events.MEDIA_ATTACHED, () => hls.loadSource(uri));
        hls.on(Events.ERROR, (_event, data) => {
          if (!data.fatal) return;
          const code = data.response?.code;
          if (code === 403 || code === 0 || data.details === ErrorDetails.MANIFEST_LOAD_ERROR) {
            setState((s) => ({ ...s, status: 'error', error: BROWSER_BLOCK }));
            hls.destroy();
            return;
          }
          if (data.type === ErrorTypes.NETWORK_ERROR) {
            hls.startLoad();
            return;
          }
          if (data.type === ErrorTypes.MEDIA_ERROR) {
            hls.recoverMediaError();
            return;
          }
          setState((s) => ({ ...s, status: 'error', error: data.details ?? 'Playback failed.' }));
          hls.destroy();
        });
      }
    }

    return () => {
      hlsRef.current?.destroy();
      hlsRef.current = null;
      el.removeEventListener('timeupdate', onTime);
      el.removeEventListener('durationchange', onTime);
      el.removeEventListener('progress', onTime);
      el.removeEventListener('play', onPlay);
      el.removeEventListener('pause', onPause);
      el.removeEventListener('waiting', onWaiting);
      el.removeEventListener('playing', onPlaying);
      el.removeEventListener('loadedmetadata', onLoaded);
      el.removeEventListener('ratechange', onRate);
      el.removeEventListener('volumechange', onVolume);
      el.removeEventListener('error', onError);
      el.pause();
      el.removeAttribute('src');
      el.remove();
      videoRef.current = null;
    };
    // Mount-scoped: the stage is keyed by uri, so a new source means a new element.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const engine = useMemo<PlayerEngine>(() => {
    const el = () => videoRef.current;
    return {
      ...state,
      status: fatalError || unsupported ? 'error' : state.status,
      error: fatalError ?? (unsupported ? 'This browser cannot play HLS streams.' : state.error),
      play: () => void el()?.play().catch(() => {}),
      pause: () => el()?.pause(),
      toggle: () => {
        const v = el();
        if (!v) return;
        if (v.paused) void v.play().catch(() => {});
        else v.pause();
      },
      seek: (seconds) => {
        const v = el();
        if (v) v.currentTime = Math.max(0, seconds);
      },
      seekBy: (delta) => {
        const v = el();
        if (v) v.currentTime = Math.max(0, Math.min(v.duration || 0, v.currentTime + delta));
      },
      setRate: (rate) => {
        const v = el();
        if (v) v.playbackRate = rate;
      },
      toggleMute: () => {
        const v = el();
        if (v) v.muted = !v.muted;
      },
      canPip: typeof document !== 'undefined' && Boolean(document.pictureInPictureEnabled),
      enterPip: () => {
        void el()?.requestPictureInPicture?.().catch(() => {});
      },
    };
  }, [state, fatalError, unsupported]);

  const onBack = useCallback(() => {
    videoRef.current?.pause();
    session.onBack();
  }, [session]);

  return (
    <PlayerChrome engine={engine} session={{ ...session, onBack }}>
      <View ref={hostRef} style={StyleSheet.absoluteFill} />
    </PlayerChrome>
  );
}