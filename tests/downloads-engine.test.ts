import { afterEach, beforeEach, describe, expect, test } from 'bun:test';
import { DownloadCancelled, runEpisodeDownload, type DownloadFs, type DownloadProgress } from '../src/downloads/engine';
import { dropResolvedStream } from '../src/api/playback';

const ZOKO = 'https://zokoanime.video';
const CDN = 'https://hls.example';
const MASTER_URL = `${CDN}/master.m3u8`;
const MEDIA_URL = `${CDN}/800/index.m3u8`;
const SEG1 = `${CDN}/800/seg1.ts`;
const SEG2 = `${CDN}/800/seg2.ts`;
const SUB_URL = `${CDN}/subs/en.vtt`;
const KEY = 'otaku-embed-v1';

const RENDITION = `#EXTM3U
#EXT-X-VERSION:4
#EXT-X-STREAM-INF:BANDWIDTH=2400000,RESOLUTION=1422x800
800/index.m3u8
`;

const MEDIA = `#EXTM3U
#EXT-X-VERSION:3
#EXT-X-TARGETDURATION:6
#EXTINF:6.000,
seg1.ts
#EXTINF:6.000,
seg2.ts
#EXT-X-ENDLIST
`;

const ENCRYPTED = `#EXTM3U
#EXT-X-TARGETDURATION:6
#EXT-X-KEY:METHOD=AES-128,URI="key.bin"
#EXTINF:6.000,
seg1.ts
#EXT-X-ENDLIST
`;

const VTT = 'WEBVTT\n\n00:00:01.000 --> 00:00:02.000\nHello\n';

/** In-memory stand-in for the native filesystem seam. */
class MemoryFs implements DownloadFs {
  files = new Map<string, Uint8Array>();
  private readonly root = '/mem';

  partPath = (id: string) => `${this.root}/${id}.ts.part`;
  finalPath = (id: string) => `${this.root}/${id}.ts`;
  subtitlePath = (id: string) => `${this.root}/${id}.vtt`;

  async openAppend(path: string, truncate: boolean) {
    if (truncate || !this.files.has(path)) this.files.set(path, new Uint8Array());
    return {
      write: async (bytes: Uint8Array) => {
        const prior = this.files.get(path) ?? new Uint8Array();
        const next = new Uint8Array(prior.length + bytes.length);
        next.set(prior);
        next.set(bytes, prior.length);
        this.files.set(path, next);
      },
      close: () => {},
    };
  }

  async finalize(part: string, final: string) {
    this.files.set(final, this.files.get(part) ?? new Uint8Array());
    this.files.delete(part);
  }

  async writeText(path: string, text: string) {
    this.files.set(path, new TextEncoder().encode(text));
  }

  async remove(path: string) {
    this.files.delete(path);
  }

  sizeOf(path: string) {
    return this.files.get(path)?.length ?? 0;
  }

  bytes(path: string) {
    return this.files.get(path) ?? new Uint8Array();
  }

  text(path: string) {
    return new TextDecoder().decode(this.bytes(path));
  }
}

const routes = new Map<string, string | Uint8Array>();
const calls: { url: string; headers: Record<string, string> }[] = [];
let inFlight = 0;
let peakInFlight = 0;
const originalFetch = globalThis.fetch;

function serve(url: string, body: string | Uint8Array) {
  routes.set(url, body);
}

function embed(config: Record<string, unknown>): string {
  const json = new TextEncoder().encode(JSON.stringify(config));
  const xored = Uint8Array.from(json, (b, i) => b ^ KEY.charCodeAt(i % KEY.length));
  let bin = '';
  for (const b of xored) bin += String.fromCharCode(b);
  return `<html><script>window.__P = "${btoa(bin)}";</script></html>`;
}

function serveEpisode(malId: number, config: Record<string, unknown>) {
  serve(`${ZOKO}/stream/mal/${malId}/1/sub`, embed(config));
  serve(`${ZOKO}/stream/mal/${malId}/1/dub`, embed(config));
}

beforeEach(() => {
  routes.clear();
  calls.length = 0;
  inFlight = 0;
  peakInFlight = 0;
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : input.toString();
    calls.push({ url, headers: (init?.headers as Record<string, string>) ?? {} });
    // A short delay so overlapping segment reads are observable.
    inFlight += 1;
    peakInFlight = Math.max(peakInFlight, inFlight);
    await new Promise((r) => setTimeout(r, 5));
    inFlight -= 1;
    const body = routes.get(url);
    if (body === undefined) return new Response('not found', { status: 404 });
    return new Response(body, { status: 200 });
  }) as typeof fetch;
});

afterEach(() => {
  globalThis.fetch = originalFetch;
});

function run(malId: number, fs: DownloadFs, extra: Partial<Parameters<typeof runEpisodeDownload>[0]> = {}) {
  const progress: DownloadProgress[] = [];
  const promise = runEpisodeDownload({
    id: `${malId}-1`,
    target: { malId, episode: 1, type: 'sub', maxHeight: 720 },
    fs,
    signal: new AbortController().signal,
    resumeFrom: 0,
    resumeSegments: 0,
    resumeVariant: null,
    onProgress: (p) => progress.push(p),
    ...extra,
  });
  return { promise, progress };
}

describe('runEpisodeDownload', () => {
  test('writes every segment in order and saves the subtitle sidecar', async () => {
    const malId = 9201;
    serveEpisode(malId, {
      src: MASTER_URL,
      subtitles: [{ lang: 'en', label: 'English', default: true, src: SUB_URL }],
    });
    serve(MASTER_URL, RENDITION);
    serve(MEDIA_URL, MEDIA);
    serve(SEG1, Uint8Array.from([1, 2, 3]));
    serve(SEG2, Uint8Array.from([4, 5, 6]));
    serve(SUB_URL, VTT);

    const fs = new MemoryFs();
    const { promise, progress } = run(malId, fs);
    const result = await promise;

    expect(result.segments).toBe(2);
    expect(result.height).toBe(800);
    expect(result.bytes).toBe(6);
    expect(Array.from(fs.bytes(result.file))).toEqual([1, 2, 3, 4, 5, 6]);
    // The partial file must be renamed away, not left behind.
    expect(fs.sizeOf(fs.partPath(`${malId}-1`))).toBe(0);
    expect(result.subtitleFile).not.toBeNull();
    expect(fs.text(result.subtitleFile as string)).toContain('WEBVTT');
    expect(progress.length).toBeGreaterThan(0);
    dropResolvedStream(malId, 1, 'sub');
  });

  test('sends the CDN Referer that the host requires', async () => {
    const malId = 9202;
    serveEpisode(malId, { src: MASTER_URL });
    serve(MASTER_URL, RENDITION);
    serve(MEDIA_URL, MEDIA);
    serve(SEG1, Uint8Array.from([1]));
    serve(SEG2, Uint8Array.from([2]));

    await run(malId, new MemoryFs()).promise;

    const segment = calls.find((c) => c.url === SEG1);
    // Without this header the CDN answers 403 and every download fails.
    expect(segment?.headers.Referer).toBe(`${ZOKO}/`);
    expect(segment?.headers.Origin).toBe(ZOKO);
    dropResolvedStream(malId, 1, 'sub');
  });

  test('resumes from a reusable partial file without refetching earlier segments', async () => {
    const malId = 9203;
    serveEpisode(malId, { src: MASTER_URL });
    serve(MASTER_URL, RENDITION);
    serve(MEDIA_URL, MEDIA);
    serve(SEG1, Uint8Array.from([1, 2, 3]));
    serve(SEG2, Uint8Array.from([4, 5, 6]));

    const fs = new MemoryFs();
    const id = `${malId}-1`;
    fs.files.set(fs.partPath(id), Uint8Array.from([1, 2, 3]));

    const result = await run(malId, fs, {
      resumeFrom: 1,
      resumeSegments: 2,
      resumeVariant: MEDIA_URL,
    }).promise;

    expect(calls.some((c) => c.url === SEG1)).toBe(false);
    expect(Array.from(fs.bytes(result.file))).toEqual([1, 2, 3, 4, 5, 6]);
    dropResolvedStream(malId, 1, 'sub');
  });

  test('discards a partial file when the rendition changed', async () => {
    const malId = 9204;
    serveEpisode(malId, { src: MASTER_URL });
    serve(MASTER_URL, RENDITION);
    serve(MEDIA_URL, MEDIA);
    serve(SEG1, Uint8Array.from([7]));
    serve(SEG2, Uint8Array.from([8]));

    const fs = new MemoryFs();
    const id = `${malId}-1`;
    fs.files.set(fs.partPath(id), Uint8Array.from([99, 99]));

    const result = await run(malId, fs, {
      resumeFrom: 1,
      resumeSegments: 5, // segment count no longer matches
      resumeVariant: MEDIA_URL,
    }).promise;

    expect(calls.some((c) => c.url === SEG1)).toBe(true);
    expect(Array.from(fs.bytes(result.file))).toEqual([7, 8]);
    dropResolvedStream(malId, 1, 'sub');
  });

  test('refuses an encrypted rendition instead of saving garbage', async () => {
    const malId = 9205;
    serveEpisode(malId, { src: MASTER_URL });
    serve(MASTER_URL, `#EXTM3U\n#EXT-X-STREAM-INF:BANDWIDTH=1,RESOLUTION=640x360\n800/index.m3u8\n`);
    serve(MEDIA_URL, ENCRYPTED);

    await expect(run(malId, new MemoryFs()).promise).rejects.toThrow(/encrypted/i);
    dropResolvedStream(malId, 1, 'sub');
  });

  test('fails when a segment comes back empty', async () => {
    const malId = 9206;
    serveEpisode(malId, { src: MASTER_URL });
    serve(MASTER_URL, RENDITION);
    serve(MEDIA_URL, `#EXTM3U\n#EXTINF:6.000,\nseg1.ts\n#EXT-X-ENDLIST\n`);
    serve(SEG1, new Uint8Array());

    await expect(run(malId, new MemoryFs()).promise).rejects.toThrow(/empty/i);
    dropResolvedStream(malId, 1, 'sub');
  });

  test('reads segments concurrently while writing them in order', async () => {
    const malId = 9208;
    const names = ['a', 'b', 'c', 'd', 'e', 'f'];
    serveEpisode(malId, { src: MASTER_URL });
    serve(MASTER_URL, RENDITION);
    serve(MEDIA_URL, `#EXTM3U\n${names.map((n) => `#EXTINF:6.000,\n${n}.ts`).join('\n')}\n#EXT-X-ENDLIST\n`);
    names.forEach((name, i) => serve(`${CDN}/800/${name}.ts`, Uint8Array.from([i + 1])));

    const fs = new MemoryFs();
    const result = await run(malId, fs).promise;

    // Serial fetching with a fixed gap was the old behaviour; anything above 1
    // proves the pipeline overlaps reads, and the cap pins the window size.
    expect(peakInFlight).toBeGreaterThan(1);
    expect(peakInFlight).toBeLessThanOrEqual(4);
    expect(Array.from(fs.bytes(result.file))).toEqual([1, 2, 3, 4, 5, 6]);
    dropResolvedStream(malId, 1, 'sub');
  });

  test('honours an aborted signal', async () => {
    const malId = 9207;
    serveEpisode(malId, { src: MASTER_URL });
    const controller = new AbortController();
    controller.abort();

    await expect(run(malId, new MemoryFs(), { signal: controller.signal }).promise).rejects.toBeInstanceOf(
      DownloadCancelled
    );
    dropResolvedStream(malId, 1, 'sub');
  });
});
