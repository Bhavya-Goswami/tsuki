export type NativeDownloadStatus = 'queued' | 'running' | 'paused' | 'done' | 'error';

export interface NativeDownloadState {
  id: string;
  malId: number;
  episode: number;
  animeTitle: string;
  episodeTitle: string | null;
  poster: string | null;
  type: 'sub' | 'dub';
  maxHeight: number;
  status: NativeDownloadStatus;
  done: number;
  total: number;
  bytes: number;
  height: number;
  variantUrl: string | null;
  file: string | null;
  subtitleFile: string | null;
  error: string | null;
  speed: number;
  etaSeconds: number;
  at: number;
  order: number;
}
