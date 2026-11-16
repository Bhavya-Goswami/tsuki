import { ApiError, fetchText, sleep } from './http';

/**
 * On-device stream resolver. No companion server: the embed page carries an
 * obfuscated player config that decodes to a direct HLS URL, which the CDN
 * only serves with the embed origin as Referer.
 */

const ZOKO_BASE = 'https://zokoanime.video';
const XOR_KEY = 'otaku-embed-v1';
const UA = 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36';
/** The HLS CDN 403s without a Referer from the embed origin. */
export const CDN_HEADERS = { 'User-Agent': UA, Referer: `${ZOKO_BASE}/`, Origin: ZOKO_BASE };
const RESOLVE_TTL = 4 * 60 * 1000;

export type StreamType = 'sub' | 'dub';

export interface StreamSubtitle {
  lang: string;
  label: string;
  default: boolean;
  url: string;
}

export interface SkipSpan {
  start: number;
  end: number;
}

export interface ResolvedStream {
  malId: number;
  episode: number;
  type: StreamType;
  serverName: string;
  embedUrl: string;
  m3u8: string;
  subtitles: StreamSubtitle[];
  downloadUrl: string | null;
  intro: SkipSpan | null;
  outro: SkipSpan | null;
}

export interface HlsVariant {
  url: string;
  height: number;
  bandwidth: number;
  encrypted: boolean;
}

export interface HlsMedia {
  segments: string[];
  encrypted: boolean;
  targetDuration: number;
  totalDuration: number;
}

const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

/** Hermes has no Buffer; decode base64 by hand so this runs on every platform. */
function base64ToBytes(input: string): Uint8Array {
  const clean = input.replace(/[^A-Za-z0-9+/]/g, '');
  const out = new Uint8Array((clean.length * 3) >> 2);
  let p = 0;
  for (let i = 0; i < clean.length; i += 4) {
    const a = B64.indexOf(clean[i]);
    const b = B64.indexOf(clean[i + 1]);
    const c = B64.indexOf(clean[i + 2]);
    const d = B64.indexOf(clean[i + 3]);
    const n = (a << 18) | (b << 12) | ((c < 0 ? 0 : c) << 6) | (d < 0 ? 0 : d);
    out[p++] = (n >> 16) & 255;
    if (c >= 0) out[p++] = (n >> 8) & 255;
    if (d >= 0) out[p++] = n & 255;
  }
  return out.subarray(0, p);
}

function utf8Decode(bytes: Uint8Array): string {
  let out = '';
  let i = 0;
  while (i < bytes.length) {
    const b = bytes[i++];
    if (b < 0x80) {
      out += String.fromCharCode(b);
    } else if (b < 0xe0) {
      out += String.fromCharCode(((b & 0x1f) << 6) | (bytes[i++] & 0x3f));
    } else if (b < 0xf0) {
      out += String.fromCharCode(((b & 0x0f) << 12) | ((bytes[i++] & 0x3f) << 6) | (bytes[i++] & 0x3f));
    } else {
      const cp =
        ((b & 0x07) << 18) | ((bytes[i++] & 0x3f) << 12) | ((bytes[i++] & 0x3f) << 6) | (bytes[i++] & 0x3f);
      const off = cp - 0x10000;
      out += String.fromCharCode(0xd800 + (off >> 10), 0xdc00 + (off & 0x3ff));
    }
  }
  return out;
}

interface PlayerConfig {
  src?: string;
  subtitles?: { lang?: string; label?: string; default?: boolean; src?: string }[];
  download_url?: string;
  skip?: { intro?: SkipSpan | null; outro?: SkipSpan | null };
}

function decodeConfig(blob: string): PlayerConfig {
  const bytes = base64ToBytes(blob);
  const plain = new Uint8Array(bytes.length);
  for (let i = 0; i < bytes.length; i++) plain[i] = bytes[i] ^ XOR_KEY.charCodeAt(i % XOR_KEY.length);
  return JSON.parse(utf8Decode(plain)) as PlayerConfig;
}

function httpUrl(value: unknown, base: string): string | null {
  if (typeof value !== 'string' || !value) return null;
  try {
    const url = new URL(value, base);
    return url.protocol === 'https:' || url.protocol === 'http:' ? url.toString() : null;
  } catch {
    return null;
  }
}

function span(value: unknown): SkipSpan | null {
  if (!value || typeof value !== 'object') return null;
  const s = value as { start?: unknown; end?: unknown };
  if (typeof s.start !== 'number' || typeof s.end !== 'number' || s.end <= s.start) return null;
  return { start: s.start, end: s.end };
}

async function resolveZoko(malId: number, episode: number, type: StreamType): Promise<ResolvedStream> {
  const embedUrl = `${ZOKO_BASE}/stream/mal/${malId}/${episode}/${type}`;
  const html = await fetchText(embedUrl, {
    timeoutMs: 18000,
    retries: 1,
    headers: { 'User-Agent': UA, 'Accept-Language': 'en-US,en;q=0.9' },
  });
  const blob = html.match(/window\.__P\s*=\s*"([^"]+)"/)?.[1];
  if (!blob) throw new ApiError('This episode has no playable stream yet');
  const config = decodeConfig(blob);
  const m3u8 = httpUrl(config.src, ZOKO_BASE);
  if (!m3u8 || !/\.m3u8(?:$|[?#])/i.test(m3u8)) {
    throw new ApiError('The source returned an invalid playlist');
  }
  const subtitles = (config.subtitles ?? []).flatMap((track) => {
    const url = httpUrl(track?.src, ZOKO_BASE);
    if (!url) return [];
    const lang = String(track.lang ?? '');
    // "Unknown" non-default tracks are noise in the picker.
    if (!track.default && lang.toLowerCase() === 'unknown') return [];
    return [{ lang, label: String(track.label || track.lang || 'Unknown'), default: Boolean(track.default), url }];
  });
  return {
    malId,
    episode,
    type,
    serverName: 'ZokoAnime',
    embedUrl,
    m3u8,
    subtitles,
    downloadUrl: httpUrl(config.download_url, ZOKO_BASE),
    intro: span(config.skip?.intro),
    outro: span(config.skip?.outro),
  };
}

const resolveCache = new Map<string, { at: number; promise: Promise<ResolvedStream> }>();

/** Resolves the requested audio track, falling back to the other one if it is unavailable. */
export function resolveStream(malId: number, episode: number, type: StreamType): Promise<ResolvedStream> {
  const key = `${malId}:${episode}:${type}`;
  const hit = resolveCache.get(key);
  if (hit && Date.now() - hit.at < RESOLVE_TTL) return hit.promise;
  const promise = (async () => {
    try {
      return await resolveZoko(malId, episode, type);
    } catch (primary) {
      const fallback: StreamType = type === 'sub' ? 'dub' : 'sub';
      try {
        return await resolveZoko(malId, episode, fallback);
      } catch {
        throw primary;
      }
    }
  })();
  promise.catch(() => resolveCache.delete(key));
  resolveCache.set(key, { at: Date.now(), promise });
  return promise;
}

export function dropResolvedStream(malId: number, episode: number, type: StreamType) {
  resolveCache.delete(`${malId}:${episode}:${type}`);
}

export async function fetchPlaylist(url: string): Promise<string> {
  return fetchText(url, { timeoutMs: 20000, retries: 2, headers: CDN_HEADERS });
}

/** Master playlist → variants; a media playlist yields a single pseudo-variant. */
export async function listVariants(m3u8: string): Promise<HlsVariant[]> {
  const text = await fetchPlaylist(m3u8);
  const lines = text.split('\n').map((l) => l.trim());
  const variants: HlsVariant[] = [];
  for (let i = 0; i < lines.length; i++) {
    if (!lines[i].startsWith('#EXT-X-STREAM-INF')) continue;
    const attrs = lines[i];
    const uri = lines.slice(i + 1).find((l) => l && !l.startsWith('#'));
    if (!uri) continue;
    const bandwidth = Number(attrs.match(/BANDWIDTH=(\d+)/)?.[1] ?? 0);
    const res = attrs.match(/RESOLUTION=\d+x(\d+)/);
    variants.push({
      url: new URL(uri, m3u8).toString(),
      height: res ? Number(res[1]) : 0,
      bandwidth,
      encrypted: false,
    });
  }
  if (!variants.length) {
    variants.push({ url: m3u8, height: 0, bandwidth: 0, encrypted: /#EXT-X-KEY/.test(text) });
  }
  return variants.sort((a, b) => b.height - a.height || b.bandwidth - a.bandwidth);
}

export async function listMedia(variantUrl: string): Promise<HlsMedia> {
  const text = await fetchPlaylist(variantUrl);
  const lines = text.split('\n').map((l) => l.trim());
  const segments: string[] = [];
  let totalDuration = 0;
  let pending = 0;
  for (const line of lines) {
    if (line.startsWith('#EXTINF:')) {
      pending = Number(line.slice(8).split(',')[0]) || 0;
    } else if (line && !line.startsWith('#')) {
      segments.push(new URL(line, variantUrl).toString());
      totalDuration += pending;
      pending = 0;
    }
  }
  return {
    segments,
    encrypted: /#EXT-X-KEY/.test(text) && !/#EXT-X-KEY:METHOD=NONE/.test(text),
    targetDuration: Number(text.match(/#EXT-X-TARGETDURATION:(\d+)/)?.[1] ?? 10),
    totalDuration,
  };
}

export function pickVariant(variants: HlsVariant[], maxHeight: number): HlsVariant | null {
  const usable = variants.filter((v) => !v.encrypted);
  if (!usable.length) return null;
  const within = usable.filter((v) => v.height > 0 && v.height <= maxHeight);
  if (within.length) return within[0];
  return usable[usable.length - 1];
}

/** Bulk segment fetches must stay gentle: upstream CDNs 429 on bursts. */
export function createThrottle(initialGap = 250) {
  let gap = initialGap;
  return {
    async wait() {
      if (gap > 0) await sleep(gap);
    },
    penalize() {
      gap = Math.min(2500, Math.round(gap * 1.6));
    },
    reward() {
      gap = Math.max(initialGap, Math.round(gap * 0.85));
    },
    get gap() {
      return gap;
    },
  };
}