import { ApiError, fetchBytes, fetchText, sleep } from '../api/http';
import { CDN_HEADERS, listMedia, listVariants, pickVariant, resolveStream, type StreamType } from '../api/playback';

/** Concurrent segment reads. Measured safe: the CDN returned 200 for 8 at once. */
const SEGMENT_WINDOW = 4;

export interface DownloadTarget {
  malId: number;
  episode: number;
  type: StreamType;
  maxHeight: number;
}

export interface DownloadProgress {
  done: number;
  total: number;
  bytes: number;
  height: number;
  variantUrl: string;
}

export interface AppendHandle {
  write: (bytes: Uint8Array) => Promise<void>;
  close: () => void;
}

/** Filesystem seam so the runner can be exercised without a device. */
export interface DownloadFs {
  partPath: (id: string) => string;
  finalPath: (id: string) => string;
  subtitlePath: (id: string) => string;
  openAppend: (path: string, truncate: boolean) => Promise<AppendHandle>;
  finalize: (part: string, final: string) => Promise<void>;
  writeText: (path: string, text: string) => Promise<void>;
  remove: (path: string) => Promise<void>;
  sizeOf: (path: string) => number;
}

export interface RunOptions {
  id: string;
  target: DownloadTarget;
  fs: DownloadFs;
  signal: AbortSignal;
  resumeFrom: number;
  resumeSegments: number;
  resumeVariant: string | null;
  onProgress: (progress: DownloadProgress) => void;
}

export interface RunResult {
  file: string;
  subtitleFile: string | null;
  bytes: number;
  segments: number;
  height: number;
}

export class DownloadCancelled extends Error {
  constructor() {
    super('Cancelled');
  }
}

const checkAbort = (signal: AbortSignal) => {
  if (signal.aborted) throw new DownloadCancelled();
};

/**
 * Fetches an episode as one playable MPEG-TS file. Segments are strictly
 * sequential with an adaptive gap — parallel bursts get the CDN to 429 us.
 */
export async function runEpisodeDownload(opts: RunOptions): Promise<RunResult> {
  const { id, target, fs, signal, onProgress } = opts;
  checkAbort(signal);

  const stream = await resolveStream(target.malId, target.episode, target.type);
  checkAbort(signal);

  const variants = await listVariants(stream.m3u8);
  const chosen = opts.resumeVariant
    ? (variants.find((v) => v.url === opts.resumeVariant) ?? pickVariant(variants, target.maxHeight))
    : pickVariant(variants, target.maxHeight);
  if (!chosen) throw new ApiError('Every rendition of this episode is DRM-protected, so it cannot be saved offline.');
  if (chosen.encrypted) throw new ApiError('This rendition is encrypted and cannot be saved offline.');

  const media = await listMedia(chosen.url);
  if (media.encrypted) throw new ApiError('This episode is encrypted and cannot be saved offline.');
  if (!media.segments.length) throw new ApiError('The source returned an empty playlist.');
  checkAbort(signal);

  // A changed rendition or segment count invalidates the partial file.
  const reusable =
    opts.resumeVariant === chosen.url && opts.resumeSegments === media.segments.length && opts.resumeFrom > 0;
  let index = reusable ? Math.min(opts.resumeFrom, media.segments.length) : 0;

  const part = fs.partPath(id);
  const handle = await fs.openAppend(part, !reusable);
  let bytes = reusable ? fs.sizeOf(part) : 0;
  const total = media.segments.length;
  /**
   * Segments fetched at once. Moving in lockstep one segment at a time with a
   * fixed gap made an episode take minutes of mostly idle waiting; the CDN
   * serves several concurrent reads without rate limiting. Halved on a 429.
   */
  let window = SEGMENT_WINDOW;

  const publish = () => onProgress({ done: index, total, bytes, height: chosen.height, variantUrl: chosen.url });
  publish();

  const fetchSegment = async (at: number) => {
    const chunk = await fetchBytes(media.segments[at], { headers: CDN_HEADERS, signal, retries: 2, timeoutMs: 30000 });
    if (!chunk.length) throw new ApiError(`Segment ${at + 1} came back empty.`);
    return chunk;
  };

  try {
    while (index < total) {
      checkAbort(signal);
      const end = Math.min(index + window, total);
      const offsets = Array.from({ length: end - index }, (_, i) => index + i);
      let batch: Uint8Array[] | null;
      try {
        batch = await Promise.all(offsets.map(fetchSegment));
      } catch (e) {
        if (signal.aborted) throw new DownloadCancelled();
        // Narrow the window and retry the same span instead of hammering a
        // host that just pushed back. At width 1 the error is real.
        if (e instanceof ApiError && e.status === 429 && window > 1) {
          window = Math.max(1, Math.floor(window / 2));
          await sleep(600);
          continue;
        }
        throw e;
      }
      // Written in segment order regardless of which fetch finished first, so a
      // partial file stays a valid prefix of the episode.
      for (const chunk of batch) {
        checkAbort(signal);
        await handle.write(chunk);
        bytes += chunk.length;
        index += 1;
        publish();
      }
    }
  } finally {
    handle.close();
  }

  checkAbort(signal);
  const final = fs.finalPath(id);
  await fs.finalize(part, final);

  let subtitleFile: string | null = null;
  const track = stream.subtitles.find((s) => s.default) ?? stream.subtitles[0];
  if (track) {
    try {
      const text = await fetchText(track.url, { headers: CDN_HEADERS, signal, timeoutMs: 15000 });
      const path = fs.subtitlePath(id);
      await fs.writeText(path, text);
      subtitleFile = path;
    } catch {
      // Captions are a bonus; a missing sidecar must not fail the episode.
    }
  }

  return { file: final, subtitleFile, bytes, segments: media.segments.length, height: chosen.height };
}