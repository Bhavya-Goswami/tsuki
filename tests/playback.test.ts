import { afterEach, beforeEach, describe, expect, test } from 'bun:test';
import {
  createThrottle,
  dropResolvedStream,
  listMedia,
  listVariants,
  pickVariant,
  resolveStream,
} from '../src/api/playback';

const CDN = 'https://hls.example';
const MASTER = `${CDN}/master.m3u8`;
const MEDIA = `${CDN}/800/index.m3u8`;

/** Captured from zokoanime via hls.dramahot.top: one rendition, no bandwidth ladder. */
const LIVE_SINGLE = `#EXTM3U
#EXT-X-VERSION:4
#EXT-X-STREAM-INF:BANDWIDTH=2400000,RESOLUTION=1422x800
800/index.m3u8
`;

const MULTI = `#EXTM3U
#EXT-X-VERSION:3
#EXT-X-STREAM-INF:BANDWIDTH=800000,RESOLUTION=640x360
360/index.m3u8
#EXT-X-STREAM-INF:BANDWIDTH=5000000,RESOLUTION=1920x1080
1080/index.m3u8
#EXT-X-STREAM-INF:BANDWIDTH=2400000,RESOLUTION=1280x720
720/index.m3u8
`;

const MEDIA_PLAYLIST = `#EXTM3U
#EXT-X-VERSION:3
#EXT-X-TARGETDURATION:6
#EXTINF:6.000,
seg1.ts
#EXTINF:5.500,
seg2.ts
#EXT-X-ENDLIST
`;

const ENCRYPTED_MEDIA = `#EXTM3U
#EXT-X-TARGETDURATION:6
#EXT-X-KEY:METHOD=AES-128,URI="key.bin"
#EXTINF:6.000,
seg1.ts
#EXT-X-ENDLIST
`;

const routes = new Map<string, string>();
const originalFetch = globalThis.fetch;

function serve(url: string, body: string) {
  routes.set(url, body);
}

beforeEach(() => {
  routes.clear();
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    const url = typeof input === 'string' ? input : input.toString();
    const body = routes.get(url);
    if (body === undefined) return new Response('not found', { status: 404 });
    return new Response(body, { status: 200 });
  }) as typeof fetch;
});

afterEach(() => {
  globalThis.fetch = originalFetch;
});

describe('listVariants', () => {
  test('sorts renditions by height and resolves relative URIs', async () => {
    serve(MASTER, MULTI);
    const variants = await listVariants(MASTER);
    expect(variants.map((v) => v.height)).toEqual([1080, 720, 360]);
    expect(variants[0].url).toBe(`${CDN}/1080/index.m3u8`);
    expect(variants[0].bandwidth).toBe(5000000);
    expect(variants.some((v) => v.encrypted)).toBe(false);
  });

  test('handles the live single-rendition master', async () => {
    serve(MASTER, LIVE_SINGLE);
    const variants = await listVariants(MASTER);
    expect(variants).toHaveLength(1);
    expect(variants[0].height).toBe(800);
    // Only one rendition, which is why the quality picker collapses to "Auto".
    expect(variants[0].url).toBe(`${CDN}/800/index.m3u8`);
  });

  test('treats a media playlist as a single pseudo-variant', async () => {
    serve(MEDIA, MEDIA_PLAYLIST);
    const variants = await listVariants(MEDIA);
    expect(variants).toHaveLength(1);
    expect(variants[0]).toMatchObject({ url: MEDIA, height: 0, bandwidth: 0, encrypted: false });
  });

  test('flags an encrypted media playlist', async () => {
    serve(MEDIA, ENCRYPTED_MEDIA);
    const [variant] = await listVariants(MEDIA);
    expect(variant.encrypted).toBe(true);
  });
});

describe('pickVariant', () => {
  const variants = [
    { url: `${CDN}/1080/index.m3u8`, height: 1080, bandwidth: 5000000, encrypted: false },
    { url: `${CDN}/720/index.m3u8`, height: 720, bandwidth: 2400000, encrypted: false },
    { url: `${CDN}/360/index.m3u8`, height: 360, bandwidth: 800000, encrypted: false },
  ];

  test('picks the highest rendition within the cap', () => {
    expect(pickVariant(variants, 720)?.height).toBe(720);
    expect(pickVariant(variants, 1080)?.height).toBe(1080);
  });

  test('falls back to the smallest rendition when every one exceeds the cap', () => {
    // Documents current behaviour: a 200p cap still downloads the 360p stream.
    expect(pickVariant(variants, 200)?.height).toBe(360);
  });

  test('ignores encrypted renditions', () => {
    const mixed = [{ ...variants[0], encrypted: true }, variants[2]];
    expect(pickVariant(mixed, 1080)?.height).toBe(360);
  });

  test('returns null when nothing is playable', () => {
    expect(pickVariant([{ ...variants[0], encrypted: true }], 1080)).toBeNull();
  });
});

describe('listMedia', () => {
  test('collects segments with absolute URLs and sums the durations', async () => {
    serve(MEDIA, MEDIA_PLAYLIST);
    const media = await listMedia(MEDIA);
    expect(media.segments).toEqual([`${CDN}/800/seg1.ts`, `${CDN}/800/seg2.ts`]);
    expect(media.totalDuration).toBeCloseTo(11.5);
    expect(media.targetDuration).toBe(6);
    expect(media.encrypted).toBe(false);
  });

  test('reports encryption', async () => {
    serve(MEDIA, ENCRYPTED_MEDIA);
    expect((await listMedia(MEDIA)).encrypted).toBe(true);
  });
});

describe('createThrottle', () => {
  test('widens the gap under pressure and respects both bounds', () => {
    const throttle = createThrottle(250);
    expect(throttle.gap).toBe(250);
    for (let i = 0; i < 12; i++) throttle.penalize();
    expect(throttle.gap).toBe(2500);
    for (let i = 0; i < 20; i++) throttle.reward();
    expect(throttle.gap).toBe(250);
  });
});

describe('resolveStream', () => {
  const KEY = 'otaku-embed-v1';

  function embed(config: Record<string, unknown>): string {
    const json = new TextEncoder().encode(JSON.stringify(config));
    const xored = Uint8Array.from(json, (b, i) => b ^ KEY.charCodeAt(i % KEY.length));
    let bin = '';
    for (const b of xored) bin += String.fromCharCode(b);
    return `<html><script>window.__P = "${btoa(bin)}";</script></html>`;
  }

  test('decodes the obfuscated player config', async () => {
    const malId = 9101;
    const embedUrl = `https://zokoanime.video/stream/mal/${malId}/1/sub`;
    serve(
      embedUrl,
      embed({
        src: `${CDN}/800/index.m3u8`,
        subtitles: [
          { lang: 'en', label: 'English', default: true, src: `${CDN}/subs/en.vtt` },
          { lang: 'unknown', label: 'Unknown', default: false, src: `${CDN}/subs/x.vtt` },
        ],
        download_url: `${CDN}/dl.mp4`,
        skip: { intro: { start: 0, end: 90 }, outro: { start: 1300, end: 1400 } },
      })
    );
    const stream = await resolveStream(malId, 1, 'sub');
    dropResolvedStream(malId, 1, 'sub');

    expect(stream.m3u8).toBe(`${CDN}/800/index.m3u8`);
    expect(stream.downloadUrl).toBe(`${CDN}/dl.mp4`);
    expect(stream.intro).toEqual({ start: 0, end: 90 });
    expect(stream.outro).toEqual({ start: 1300, end: 1400 });
    // Non-default "Unknown" tracks are noise and must be dropped.
    expect(stream.subtitles).toHaveLength(1);
    expect(stream.subtitles[0].lang).toBe('en');
  });

  test('surfaces an unplayable episode when the config blob is missing', async () => {
    const malId = 9102;
    serve(`https://zokoanime.video/stream/mal/${malId}/1/sub`, '<html>no config here</html>');
    await expect(resolveStream(malId, 1, 'sub')).rejects.toThrow(/no playable stream/i);
    dropResolvedStream(malId, 1, 'sub');
  });

  test('rejects a config whose src is not a playlist', async () => {
    const malId = 9103;
    serve(
      `https://zokoanime.video/stream/mal/${malId}/1/sub`,
      embed({ src: `${CDN}/video.mp4` })
    );
    await expect(resolveStream(malId, 1, 'sub')).rejects.toThrow(/invalid playlist/i);
    dropResolvedStream(malId, 1, 'sub');
  });
});
