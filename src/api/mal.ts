import { fetchText, sleep } from './http';
import type { AnimeInfo, Theme, Themes } from './types';

/** Optional MAL enrichment. Browsers block this via CORS; the app degrades to AniList-only. */
export interface MalEnrichment {
  info: Partial<AnimeInfo>;
  themes: Themes;
}

const cache = new Map<number, Promise<MalEnrichment>>();
const TTL = 30 * 60 * 1000;
const stamps = new Map<number, number>();

const MAL_HEADERS = {
  'User-Agent': 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Mobile Safari/537.36',
  'Accept-Language': 'en-US,en;q=0.9',
};

const num = (s: string | null | undefined): number | null => {
  if (!s) return null;
  const n = Number(s.replace(/,/g, ''));
  return Number.isFinite(n) ? n : null;
};

/** MAL renders metadata as label/value table rows; read the whole page as one map. */
function infoTable(html: string): Map<string, string> {
  const rows = new Map<string, string>();
  for (const tr of html.match(/<tr[^>]*>[\s\S]*?<\/tr>/g) ?? []) {
    const cells = tr.match(/<td[^>]*>[\s\S]*?<\/td>/g);
    if (!cells || cells.length < 2) continue;
    const label = stripTags(cells[0]);
    if (!label || label.length > 16 || rows.has(label)) continue;
    rows.set(label, stripTags(cells[1]));
  }
  return rows;
}

/** MAL dropped the "Members" row; the per-status buckets still sum to it. */
const MEMBER_BUCKETS = ['Watching', 'Completed', 'On-Hold', 'Dropped', 'Plan to Watch'];

function memberCount(rows: Map<string, string>): number | null {
  let total = 0;
  let found = false;
  for (const label of MEMBER_BUCKETS) {
    const n = num(rows.get(label));
    if (n != null) {
      total += n;
      found = true;
    }
  }
  return found ? total : null;
}

const stripTags = (s: string): string =>
  s
    .replace(/<[^>]*>/g, '')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#039;|&apos;/g, "'")
    .replace(/&nbsp;/g, ' ')
    .trim();

/** A row reads `1: "Title" by Artist (eps 1-25)` once markup is stripped. */
const SONG_ROW = /(\d+):\s*"(.+)"\s+by\s+(.+?)\s*\((eps?[^)]*)\)/i;

function songEntries(block: string): Theme[] {
  const entries: Theme[] = [];
  for (const row of block.match(/<tr[^>]*>[\s\S]*?<\/tr>/g) ?? []) {
    const m = stripTags(row).match(SONG_ROW);
    if (!m) continue;
    entries.push({
      number: num(m[1]),
      title: m[2].trim(),
      artist: m[3].trim(),
      episodes: m[4],
      spotifyUrl: row.match(/spotify_url_\d+"\s+value="([^"]+)"/)?.[1] ?? null,
    });
  }
  return entries;
}

/** Openings and endings are separate sections, marked `theme-songs-op` / `-ed`. */
function parseThemes(html: string): Themes {
  const out: Themes = { opening: null, ending: null };
  const opAt = html.indexOf('class="theme-songs-op"');
  if (opAt < 0) return out;
  let edAt = html.indexOf('class="theme-songs-ed"', opAt);
  if (edAt < 0) edAt = html.length;
  const afterEd = html.slice(edAt);
  const nextHeading = afterEd.search(/<h2/);
  const endingBlock = edAt < html.length ? afterEd.slice(0, nextHeading < 0 ? afterEd.length : nextHeading) : '';
  const opening = songEntries(html.slice(opAt, edAt));
  const ending = songEntries(endingBlock);
  if (opening.length) out.opening = opening;
  if (ending.length) out.ending = ending;
  return out;
}

async function scrape(malId: number): Promise<MalEnrichment> {
  const html = await fetchText(`https://myanimelist.net/anime/${malId}`, {
    timeoutMs: 12000,
    retries: 1,
    headers: MAL_HEADERS,
  });
  const rows = infoTable(html);
  const score = num(html.match(/itemprop="ratingValue"[^>]*>\s*([\d.]+)/)?.[1]);
  const info: Partial<AnimeInfo> = {
    rating: rows.get('Rating') ?? null,
    duration: rows.get('Duration') ?? null,
    source: rows.get('Source') ?? null,
    aired: rows.get('Aired') ?? null,
    popularity: num(rows.get('Popularity')?.replace('#', '')),
    members: memberCount(rows),
    scoredBy: num(html.match(/itemprop="ratingCount"[^>]*>\s*([\d,]+)/)?.[1]),
  };
  if (score) info.score = score;
  const premiered = rows.get('Premiered');
  if (premiered) info.premiered = premiered;
  return { info, themes: parseThemes(html) };
}

export function getMalEnrichment(malId: number): Promise<MalEnrichment> {
  const at = stamps.get(malId) ?? 0;
  const hit = cache.get(malId);
  if (hit && Date.now() - at < TTL) return hit;
  const promise = scrape(malId);
  promise.catch(() => {
    cache.delete(malId);
    stamps.delete(malId);
  });
  stamps.set(malId, Date.now());
  cache.set(malId, promise);
  return promise;
}

/** Complete episode lists scraped from MAL episode pages (30 rows/page). */
export interface ScrapedEpisode {
  num: number;
  title: string | null;
  aired: string | null;
  filler: boolean;
  recap: boolean;
}

interface EpisodePage {
  episodes: ScrapedEpisode[];
  lastOffset: number | null;
}

const MAL_PAGE = 30;
const epPages = new Map<string, { at: number; promise: Promise<EpisodePage> }>();
const epChunks = new Map<string, { at: number; promise: Promise<ScrapedEpisode[]> }>();
const chunkRows = new Map<string, ScrapedEpisode[]>();
const epTotals = new Map<number, { at: number; promise: Promise<number> }>();

function parseEpisodePage(html: string): EpisodePage {
  const episodes: ScrapedEpisode[] = [];
  const rows = html.matchAll(
    /<td class="episode-number nowrap">(\d+)<\/td>\s*<td class="episode-title va-t">([\s\S]*?)<\/td>/g
  );
  for (const row of rows) {
    const body = row[2];
    const title = stripTags(body.match(/<span class="fs16 lh18 fw-b">([\s\S]*?)<\/span>/)?.[1] ?? '') || null;
    const metaBlock = body.match(/<span class="fn-grey2">([\s\S]*?)<span class="fl-r">/)?.[1] ?? '';
    const metaText = stripTags(metaBlock);
    const aired = metaText.replace(/\s*-\s*(Filler|Recap)\s*$/i, '').trim() || null;
    episodes.push({
      num: Number(row[1]),
      title,
      aired,
      filler: /-\s*Filler/i.test(metaText),
      recap: /-\s*Recap/i.test(metaText),
    });
  }
  const last = html.match(/episode\?offset=(\d+)" class="icon-last"/);
  return { episodes, lastOffset: last ? Number(last[1]) : null };
}

function fetchEpisodePage(malId: number, offset: number): Promise<EpisodePage> {
  const key = `${malId}:${offset}`;
  const hit = epPages.get(key);
  if (hit && Date.now() - hit.at < TTL) return hit.promise;
  const promise = fetchText(`https://myanimelist.net/anime/${malId}/Tsuki/episode?offset=${offset}`, {
    timeoutMs: 15000,
    retries: 1,
    headers: MAL_HEADERS,
  }).then(parseEpisodePage);
  promise.catch(() => epPages.delete(key));
  epPages.set(key, { at: Date.now(), promise });
  return promise;
}

/** 100 episodes per selector page, aligned to MAL's 30-row offsets and filtered by episode number. */
export function getMalEpisodeChunk(malId: number, page: number): Promise<ScrapedEpisode[]> {
  const key = `${malId}:${page}`;
  const hit = epChunks.get(key);
  if (hit && Date.now() - hit.at < TTL) return hit.promise;
  const promise = (async () => {
    const start = (page - 1) * 100;
    const firstOffset = Math.floor(start / MAL_PAGE) * MAL_PAGE;
    const out: ScrapedEpisode[] = [];
    for (let i = 0; i < 4; i++) {
      let pg: EpisodePage;
      try {
        pg = await fetchEpisodePage(malId, firstOffset + i * MAL_PAGE);
      } catch (e) {
        if (i === 0) throw e;
        break;
      }
      out.push(...pg.episodes);
      if (pg.episodes.length < MAL_PAGE) break;
      if (i < 3) await sleep(220);
    }
    const rows = out.filter((r) => r.num > start && r.num <= start + 100);
    chunkRows.set(key, rows);
    return rows;
  })();
  promise.catch(() => epChunks.delete(key));
  epChunks.set(key, { at: Date.now(), promise });
  return promise;
}

export function peekEpisodeChunk(malId: number, page: number): ScrapedEpisode[] | null {
  return chunkRows.get(`${malId}:${page}`) ?? null;
}

export function getMalEpisodeTotal(malId: number): Promise<number> {
  const hit = epTotals.get(malId);
  if (hit && Date.now() - hit.at < TTL) return hit.promise;
  const promise = (async () => {
    const first = await fetchEpisodePage(malId, 0);
    if (first.lastOffset == null) return first.episodes.length;
    const last = await fetchEpisodePage(malId, first.lastOffset);
    return first.lastOffset + last.episodes.length;
  })();
  promise.catch(() => epTotals.delete(malId));
  epTotals.set(malId, { at: Date.now(), promise });
  return promise;
}