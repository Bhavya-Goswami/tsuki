import { File, FileMode } from 'expo-file-system';

/**
 * Saved episodes are concatenated MPEG-TS, which the progressive extractor
 * plays without audio on device. Wrapping the same bytes in a local byte-range
 * HLS playlist routes offline playback through the HLS pipeline that streaming
 * already uses, so both paths behave identically.
 */

const PACKET = 188;
const CHUNK = PACKET * 20000;

function pesPts(b: Uint8Array, p: number): number | null {
  // Some muxers omit the pointer_field, so accept the PES header at either offset.
  for (const q of [p, p + 1]) {
    if (q + 14 >= b.length) continue;
    if (b[q] !== 0 || b[q + 1] !== 0 || b[q + 2] !== 1 || b[q + 3] !== 0xe0) continue;
    if (!(b[q + 7] & 0x80)) continue;
    const i = q + 9;
    return (
      (((b[i] >> 1) & 7) * 2 ** 30 + (b[i + 1] << 22) + ((b[i + 2] >> 1) << 15) + (b[i + 3] << 7) + (b[i + 4] >> 1)) /
      90000
    );
  }
  return null;
}

interface Chunk {
  offset: number;
  length: number;
  duration: number;
}

/** Each original HLS segment starts with a PAT; video PES timestamps give durations. */
async function scanChunks(file: File): Promise<Chunk[]> {
  const handle = file.open(FileMode.ReadOnly);
  const starts: number[] = [];
  const first: number[] = [];
  const last: number[] = [];
  let base = 0;
  try {
    for (;;) {
      const bytes = await handle.readBytes(CHUNK);
      if (!bytes.length) break;
      for (let off = 0; off + PACKET <= bytes.length; off += PACKET) {
        if (bytes[off] !== 0x47 || !(bytes[off + 1] & 0x40)) continue;
        const pid = ((bytes[off + 1] & 0x1f) << 8) | bytes[off + 2];
        const afc = (bytes[off + 3] >> 4) & 3;
        let p = off + 4;
        if (afc & 2) p += 1 + bytes[p];
        if (!(afc & 1) || p + 14 >= off + PACKET) continue;
        if (pid === 0) {
          const at = base + off;
          if (starts[starts.length - 1] !== at) {
            starts.push(at);
            first.push(NaN);
            last.push(NaN);
          }
          continue;
        }
        if (!starts.length) continue;
        const t = pesPts(bytes, p);
        if (t === null) continue;
        const i = starts.length - 1;
        if (Number.isNaN(first[i])) first[i] = t;
        last[i] = t;
      }
      base += bytes.length;
      if (bytes.length < CHUNK) break;
    }
  } finally {
    handle.close();
  }
  if (!starts.length) throw new Error('Not a transport stream');
  const num = (v: number | undefined, fallback: number) => (v === undefined || Number.isNaN(v) ? fallback : v);
  const chunks: Chunk[] = [];
  for (let i = 0; i < starts.length; i++) {
    const end = i + 1 < starts.length ? starts[i + 1] : file.size;
    const from = num(first[i], num(last[i - 1], 0));
    const to = i + 1 < starts.length ? num(first[i + 1], num(last[i], from) + 0.04) : num(last[i], from) + 0.04;
    chunks.push({ offset: starts[i], length: end - starts[i], duration: Math.max(0.1, to - from) });
  }
  return chunks;
}

export async function ensureLocalPlaylist(fileUri: string): Promise<string> {
  const file = new File(fileUri);
  if (!file.exists) throw new Error('Missing saved file');
  const playlistUri = fileUri.replace(/\.ts$/, '.m3u8');
  const playlist = new File(playlistUri);
  const marker = `# tsuki-size:${file.size}`;
  // ExoPlayer rejects any playlist whose first line is not #EXTM3U.
  if (playlist.exists && (await playlist.text()).startsWith(`#EXTM3U\n${marker}`)) return playlistUri;
  const chunks = await scanChunks(file);
  const target = Math.ceil(Math.max(...chunks.map((c) => c.duration)));
  const body = chunks
    .map((c) => `#EXTINF:${c.duration.toFixed(3)},\n#EXT-X-BYTERANGE:${c.length}@${c.offset}\n${fileUri}`)
    .join('\n');
  const text = `#EXTM3U\n${marker}\n#EXT-X-VERSION:4\n#EXT-X-PLAYLIST-TYPE:VOD\n#EXT-X-TARGETDURATION:${target}\n#EXT-X-MEDIA-SEQUENCE:0\n${body}\n#EXT-X-ENDLIST\n`;
  if (!playlist.exists) playlist.create({ intermediates: true });
  await playlist.write(text);
  return playlistUri;
}

export function removeLocalPlaylist(fileUri: string) {
  try {
    const playlist = new File(fileUri.replace(/\.ts$/, '.m3u8'));
    if (playlist.exists) playlist.delete();
  } catch {
    // playlist is a cache; leaving it behind is harmless
  }
}