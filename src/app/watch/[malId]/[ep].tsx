import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import * as ScreenOrientation from 'expo-screen-orientation';
import { getAnimeInfoFast, getEpisodeMeta, getEpisodeTotal } from '../../../api/anivault';
import { ApiError, fetchText } from '../../../api/http';
import { CDN_HEADERS, dropResolvedStream, listVariants, resolveStream, type StreamType } from '../../../api/playback';
import { getCachedAnime } from '../../../store/detailCache';
import { useDownloads } from '../../../store/downloads';
import { useWatched } from '../../../store/watched';
import { clearPosition, flushPositions, resumeAt, savePosition } from '../../../store/positions';
import { usePrefs } from '../../../store/prefs';
import { PlayerStage } from '../../../player/PlayerStage';
import { parseVtt, type PlayerSession, type QualityOption, type SubtitleCue } from '../../../player/types';

const AUTO = 'auto';

export default function WatchScreen() {
  const { prefs } = usePrefs();
  const params = useLocalSearchParams<{ malId: string; ep: string; type?: string; offline?: string }>();
  const malId = Number(Array.isArray(params.malId) ? params.malId[0] : params.malId);
  const episode = Number(Array.isArray(params.ep) ? params.ep[0] : params.ep);

  // Let the device rotate while watching; the rest of the app stays portrait.
  useEffect(() => {
    if (Platform.OS === 'web') return;
    ScreenOrientation.unlockAsync().catch(() => {});
    return () => {
      ScreenOrientation.lockAsync(ScreenOrientation.OrientationLock.PORTRAIT_UP).catch(() => {});
    };
  }, []);

  useEffect(() => () => flushPositions(), []);

  if (!Number.isFinite(malId) || !Number.isFinite(episode)) return <View style={styles.root} />;

  return (
    <WatchSession
      key={`${malId}:${episode}`}
      malId={malId}
      episode={episode}
      initialType={params.type === 'dub' || params.type === 'sub' ? params.type : prefs.defaultAudio}
      wantOffline={params.offline === '1'}
    />
  );
}

/** Keyed per episode so playback state resets on advance without a reset effect. */
function WatchSession({
  malId,
  episode,
  initialType,
  wantOffline,
}: {
  malId: number;
  episode: number;
  initialType: StreamType;
  wantOffline: boolean;
}) {
  const router = useRouter();
  const { prefs } = usePrefs();
  const { mark } = useWatched();
  const downloads = useDownloads();

  const [type, setType] = useState<StreamType>(initialType);
  const [quality, setQuality] = useState(AUTO);
  const [nonce, setNonce] = useState(0);
  const [startAt, setStartAt] = useState(() => resumeAt(malId, episode));
  const playheadRef = useRef(startAt);

  const cached = getCachedAnime(malId);
  const offlineItem = downloads.get(malId, episode);
  const offline = wantOffline && offlineItem?.status === 'done' && !!offlineItem.file;

  const infoQuery = useQuery({
    queryKey: ['anime-info-fast', malId],
    queryFn: () => getAnimeInfoFast(malId),
    enabled: Number.isFinite(malId) && !cached,
    staleTime: 60 * 60 * 1000,
  });
  const animeTitle = cached?.title ?? infoQuery.data?.titleEnglish ?? infoQuery.data?.title ?? 'Tsuki';
  const poster = cached?.poster ?? infoQuery.data?.poster ?? null;

  const metaQuery = useQuery({
    queryKey: ['episode-meta', malId, episode],
    queryFn: () => getEpisodeMeta(malId, episode),
    staleTime: 60 * 60 * 1000,
  });

  const totalQuery = useQuery({
    queryKey: ['episode-total', malId],
    queryFn: () => getEpisodeTotal(malId),
    staleTime: 60 * 60 * 1000,
  });

  const streamQuery = useQuery({
    queryKey: ['stream', malId, episode, type, nonce],
    queryFn: () => resolveStream(malId, episode, type),
    enabled: !offline && Number.isFinite(malId) && Number.isFinite(episode),
    staleTime: 3 * 60 * 1000,
    retry: 0,
  });

  const masterUrl = streamQuery.data?.m3u8 ?? null;
  const variantQuery = useQuery({
    queryKey: ['variants', masterUrl],
    queryFn: () => listVariants(masterUrl as string),
    enabled: !!masterUrl && Platform.OS !== 'web',
    staleTime: 3 * 60 * 1000,
    retry: 0,
  });

  const subtitleUrl = useMemo(() => {
    if (offline) return null;
    const tracks = streamQuery.data?.subtitles ?? [];
    return (tracks.find((t) => t.default) ?? tracks[0])?.url ?? null;
  }, [offline, streamQuery.data]);

  const localSubs = offlineItem?.subtitleFile ?? null;
  const subsQuery = useQuery({
    queryKey: ['subtitle-cues', subtitleUrl, localSubs],
    queryFn: async (): Promise<SubtitleCue[]> => {
      if (localSubs) {
        const { File } = await import('expo-file-system');
        return parseVtt(await new File(localSubs).text());
      }
      if (!subtitleUrl) return [];
      return parseVtt(await fetchText(subtitleUrl, { headers: CDN_HEADERS, timeoutMs: 15000 }));
    },
    enabled: Platform.OS !== 'web' && (!!subtitleUrl || !!localSubs),
    staleTime: 60 * 60 * 1000,
    retry: 0,
  });

  const qualities = useMemo<QualityOption[]>(() => {
    const variants = (variantQuery.data ?? []).filter((v) => !v.encrypted);
    if (variants.length < 2) return [{ id: AUTO, label: 'Auto', height: 0 }];
    return [
      { id: AUTO, label: 'Auto', height: 0 },
      ...variants.map((v) => ({ id: v.url, label: `${v.height || '?'}p`, height: v.height })),
    ];
  }, [variantQuery.data]);

  // Auto quality still honors the data-saver cap when renditions are known.
  const cappedAuto = useMemo(() => {
    if (prefs.qualityCap === 'auto') return null;
    const cap = Number(prefs.qualityCap);
    const variants = (variantQuery.data ?? []).filter((v) => !v.encrypted && v.height > 0 && v.height <= cap);
    if (!variants.length) return null;
    return variants.reduce((best, v) => (v.height > best.height ? v : best)).url;
  }, [variantQuery.data, prefs.qualityCap]);

  const uri = offline ? (offlineItem?.file ?? null) : quality === AUTO ? (cappedAuto ?? masterUrl) : quality;

  // Swapping renditions reloads the source; startAt carries the playhead across.
  const onQuality = useCallback((id: string) => {
    setStartAt(playheadRef.current);
    setQuality(id);
  }, []);

  const onProgress = useCallback(
    (time: number, duration: number) => {
      playheadRef.current = time;
      savePosition(malId, episode, time, duration, { title: animeTitle, poster });
      if (duration > 0 && time / duration >= 0.85) mark(malId, episode);
    },
    [animeTitle, episode, malId, mark, poster]
  );

  const totalEp = totalQuery.data ?? cached?.episodes ?? null;
  const hasNext = totalEp == null ? true : episode < totalEp;

  const goEpisode = useCallback(
    (next: number) => {
      flushPositions();
      router.replace({ pathname: '/watch/[malId]/[ep]', params: { malId: String(malId), ep: String(next), type } });
    },
    [malId, router, type]
  );

  const onEnded = useCallback(() => {
    mark(malId, episode);
    clearPosition(malId, episode);
    if (hasNext && prefs.autoplayNext) goEpisode(episode + 1);
  }, [episode, goEpisode, hasNext, malId, mark, prefs.autoplayNext]);

  const onDownload = useCallback(() => {
    downloads.enqueue({
      malId,
      episode,
      animeTitle,
      episodeTitle: metaQuery.data?.title ?? null,
      poster,
      type,
    });
  }, [animeTitle, downloads, episode, malId, metaQuery.data, poster, type]);

  const downloadLabel = !downloads.supported
    ? 'Downloads need the Android app'
    : offlineItem?.status === 'done'
      ? 'Saved offline'
      : offlineItem?.status === 'running'
        ? 'Downloading…'
        : offlineItem?.status === 'queued'
          ? 'In queue'
          : offlineItem?.status === 'paused'
            ? 'Download paused'
            : 'Download episode';

  const onRetry = useCallback(() => {
    dropResolvedStream(malId, episode, type);
    setNonce((n) => n + 1);
  }, [episode, malId, type]);

  const onBack = useCallback(() => {
    flushPositions();
    if (router.canGoBack()) router.back();
    else router.replace({ pathname: '/anime/[id]', params: { id: String(malId) } });
  }, [malId, router]);

  const resolveError =
    streamQuery.error instanceof ApiError
      ? streamQuery.error.message
      : streamQuery.isError
        ? 'This episode has no reachable stream right now.'
        : null;

  const session = useMemo<PlayerSession>(
    () => ({
      malId,
      episode,
      animeTitle,
      episodeTitle: metaQuery.data?.title ?? null,
      poster,
      streamType: type,
      offline,
      intro: streamQuery.data?.intro ?? null,
      outro: streamQuery.data?.outro ?? null,
      subtitles: streamQuery.data?.subtitles ?? [],
      subtitleCues: subsQuery.data ?? [],
      qualities,
      quality,
      onQuality,
      onStreamType: setType,
      hasNext,
      onNext: () => goEpisode(episode + 1),
      onBack,
      onRetry,
      onDownload,
      downloadLabel,
      downloadBusy: offlineItem?.status === 'running' || offlineItem?.status === 'queued',
      startAt,
      onProgress,
      onEnded,
    }),
    [
      malId, episode, animeTitle, metaQuery.data, poster, type, offline, streamQuery.data, subsQuery.data,
      qualities, quality, startAt, onQuality, hasNext, goEpisode, onBack, onRetry, onDownload, downloadLabel,
      offlineItem?.status, onProgress, onEnded,
    ]
  );

  return (
    <PlayerStage
      uri={resolveError ? null : uri}
      headers={CDN_HEADERS}
      offline={offline}
      fatalError={offline ? null : resolveError}
      session={session}
    />
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: '#000',
  },
});