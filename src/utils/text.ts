const ENTITIES: Record<string, string> = {
  '&amp;': '&',
  '&lt;': '<',
  '&gt;': '>',
  '&quot;': '"',
  '&#039;': "'",
  '&apos;': "'",
  '&mdash;': '—',
  '&ndash;': '–',
  '&hellip;': '…',
  '&nbsp;': ' ',
};

export function stripHtml(html: string | null): string | null {
  if (!html) return null;
  const text = html
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<[^>]*>/g, '')
    .replace(/&#(\d+);/g, (_, code) => String.fromCharCode(Number(code)))
    .replace(/&[a-z]+;/gi, (m) => ENTITIES[m.toLowerCase()] ?? m);
  return text.replace(/\n{3,}/g, '\n\n').trim() || null;
}

/** AniList scores are 0–100; show as a 10-point rating. */
export function formatScore(score: number | null): string | null {
  if (!score) return null;
  return (score / 10).toFixed(1);
}

const FORMAT_LABELS: Record<string, string> = {
  TV: 'TV',
  TV_SHORT: 'TV Short',
  MOVIE: 'Movie',
  SPECIAL: 'Special',
  OVA: 'OVA',
  ONA: 'ONA',
  MUSIC: 'Music',
};

export function formatFormat(format: string | null): string | null {
  if (!format) return null;
  return FORMAT_LABELS[format] ?? format;
}

const STATUS_LABELS: Record<string, string> = {
  FINISHED: 'Finished',
  RELEASING: 'Airing',
  NOT_YET_RELEASED: 'Upcoming',
  CANCELLED: 'Cancelled',
  HIATUS: 'Hiatus',
};

export function formatStatus(status: string | null): string | null {
  if (!status) return null;
  return STATUS_LABELS[status] ?? status;
}

export function seasonLabel(season: string, year: number): string {
  const s = season.charAt(0) + season.slice(1).toLowerCase();
  return `${s} ${year}`;
}

export function titleEdition(title: string): string | null {
  const season = title.match(/\bseason\s*(\d+)\b/i)?.[1] ?? title.match(/\b(\d+)(?:st|nd|rd|th)\s+season\b/i)?.[1];
  if (season) return `Season ${season}`;
  const part = title.match(/\bpart\s*(\d+)\b/i)?.[1] ?? title.match(/\b(\d+)(?:st|nd|rd|th)\s+part\b/i)?.[1];
  return part ? `Part ${part}` : null;
}