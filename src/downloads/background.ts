import { PermissionsAndroid, Platform } from 'react-native';
import type { NativeDownloadState } from '../../modules/tsuki-downloads';

export interface NativeJobInput {
  id: string;
  malId: number;
  episode: number;
  animeTitle: string;
  episodeTitle: string | null;
  poster: string | null;
  type: 'sub' | 'dub';
  maxHeight: number;
  status: 'queued' | 'running' | 'paused' | 'done' | 'error';
  done: number;
  total: number;
  bytes: number;
  height: number;
  variantUrl: string | null;
  file: string | null;
  subtitleFile: string | null;
  error: string | null;
  at: number;
}

interface NativeApi {
  syncJobs: (payload: string, wifiOnly: boolean) => Promise<string>;
  getStates: () => string;
  removeJob: (id: string) => void;
}

let native: NativeApi | null = null;
if (Platform.OS === 'android') {
  try {
    // Optional native module: this must not break Expo Go or web bundling.
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    native = require('../../modules/tsuki-downloads').default as NativeApi;
  } catch {
    native = null;
  }
}

let askedForNotifications = false;

export const backgroundDownloadsEnabled = native !== null;

export function ensureNotificationPermission(): Promise<void> {
  if (!native || Number(Platform.Version) < 33 || askedForNotifications) return Promise.resolve();
  askedForNotifications = true;
  return PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS)
    .then(() => undefined)
    .catch(() => undefined);
}

export function readNativeStates(): NativeDownloadState[] | null {
  if (!native) return null;
  try {
    return JSON.parse(native.getStates()) as NativeDownloadState[];
  } catch {
    return null;
  }
}

export async function syncNativeJobs(items: NativeJobInput[], removed: string[] = []): Promise<NativeDownloadState[] | null> {
  if (!native) return null;
  try {
    const states = await native.syncJobs(JSON.stringify({ items, removed }), false);
    return JSON.parse(states) as NativeDownloadState[];
  } catch {
    return null;
  }
}

export function removeNativeJob(id: string) {
  try {
    native?.removeJob(id);
  } catch {
    // The queue index remains authoritative if the worker has already exited.
  }
}
