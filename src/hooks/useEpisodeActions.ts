import { useCallback, type ComponentProps } from 'react';
import { useRouter } from 'expo-router';
import type { Ionicons } from '@expo/vector-icons';
import type { Anime } from '../api/types';
import { useDownloads } from '../store/downloads';
import { usePrefs } from '../store/prefs';

type IconName = ComponentProps<typeof Ionicons>['name'];

export interface EpisodeDownloadState {
  label: string;
  icon: IconName;
  busy: boolean;
}

/** Play / save controls shared by the detail page, episode grid and player. */
export function useEpisodeActions(anime: Anime | null, notify?: (msg: string) => void) {
  const router = useRouter();
  const { prefs } = usePrefs();
  const { supported, backgroundDownloads, enqueue, get, pause, resume, retry } = useDownloads();

  const play = useCallback(
    (episode: number, offline = false) => {
      if (!anime) return;
      router.push({
        pathname: '/watch/[malId]/[ep]',
        params: { malId: String(anime.malId), ep: String(episode), offline: offline ? '1' : '0' },
      });
    },
    [anime, router]
  );

  const downloadState = useCallback(
    (episode: number): EpisodeDownloadState => {
      if (!supported) return { label: 'App only', icon: 'phone-portrait-outline', busy: false };
      const item = anime ? get(anime.malId, episode, prefs.downloadAudio) : null;
      switch (item?.status) {
        case 'queued':
          return { label: 'Queued', icon: 'time-outline', busy: true };
        case 'running':
          return { label: `${item.total ? Math.round((item.done / item.total) * 100) : 0}%`, icon: 'pause', busy: true };
        case 'paused':
          return { label: 'Resume', icon: 'play', busy: true };
        case 'done':
          return { label: 'Saved', icon: 'checkmark-circle', busy: false };
        case 'error':
          return { label: 'Retry', icon: 'refresh', busy: false };
        default:
          return { label: 'Download', icon: 'download-outline', busy: false };
      }
    },
    [supported, anime, get, prefs.downloadAudio]
  );

  const download = useCallback(
    (episode: number) => {
      if (!anime) return;
      if (!supported) {
        notify?.('Downloads work in the Android app');
        return;
      }
      const item = get(anime.malId, episode, prefs.downloadAudio);
      if (item) {
        if (item.status === 'done') {
          play(episode, true);
          return;
        }
        if (item.status === 'running' || item.status === 'queued') {
          pause(item.id);
          notify?.(`Paused episode ${episode}`);
          return;
        }
        if (item.status === 'error') {
          retry(item.id);
          notify?.(`Retrying episode ${episode}`);
        } else {
          resume(item.id);
          notify?.(`Resuming episode ${episode}`);
        }
        return;
      }
      const result = enqueue({
        malId: anime.malId,
        episode,
        animeTitle: anime.title,
        poster: anime.poster,
        type: prefs.downloadAudio,
      });
      notify?.(
        result === 'queued'
          ? `Episode ${episode} queued · ${prefs.downloadAudio.toUpperCase()}${backgroundDownloads ? ' · background' : ''}`
          : `Episode ${episode} is already queued`
      );
    },
    [anime, supported, backgroundDownloads, get, enqueue, pause, resume, retry, play, notify, prefs.downloadAudio]
  );

  const isSaved = useCallback(
    (episode: number) => (anime ? get(anime.malId, episode)?.status === 'done' : false),
    [anime, get]
  );

  return { play, download, downloadState, isSaved, supported };
}