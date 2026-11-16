import type { SkipSpan, StreamSubtitle, StreamType } from '../api/playback';

export interface PlayerEngine {
  status: 'loading' | 'ready' | 'error';
  error: string | null;
  playing: boolean;
  buffering: boolean;
  currentTime: number;
  duration: number;
  buffered: number;
  rate: number;
  muted: boolean;
  play: () => void;
  pause: () => void;
  toggle: () => void;
  seek: (seconds: number) => void;
  seekBy: (delta: number) => void;
  setRate: (rate: number) => void;
  toggleMute: () => void;
  enterPip?: () => void;
  canPip: boolean;
}

export interface QualityOption {
  id: string;
  label: string;
  height: number;
}

export interface PlayerSession {
  malId: number;
  episode: number;
  animeTitle: string;
  episodeTitle: string | null;
  poster: string | null;
  streamType: StreamType;
  offline: boolean;
  intro: SkipSpan | null;
  outro: SkipSpan | null;
  subtitles: StreamSubtitle[];
  subtitleCues: SubtitleCue[];
  qualities: QualityOption[];
  quality: string;
  onQuality: (id: string) => void;
  onStreamType: (type: StreamType) => void;
  hasNext: boolean;
  onNext: () => void;
  onBack: () => void;
  onRetry: () => void;
  onDownload: () => void;
  downloadLabel: string;
  downloadBusy: boolean;
  startAt: number;
  onProgress: (time: number, duration: number) => void;
  onEnded: () => void;
}

export interface SubtitleCue {
  start: number;
  end: number;
  text: string;
}

const TIME_RE = /(\d{1,2}:)?(\d{1,2}):(\d{2})[.,](\d{3})/g;

function parseStamp(value: string): number | null {
  TIME_RE.lastIndex = 0;
  const m = TIME_RE.exec(value);
  if (!m) return null;
  const hours = m[1] ? Number(m[1].slice(0, -1)) : 0;
  return hours * 3600 + Number(m[2]) * 60 + Number(m[3]) + Number(m[4]) / 1000;
}

/** Minimal WebVTT/SRT reader — enough for styled burned-in captions on both platforms. */
export function parseVtt(raw: string): SubtitleCue[] {
  const cues: SubtitleCue[] = [];
  const blocks = raw.replace(/^/, '').replace(/\r/g, '').split(/\n{2,}/);
  for (const block of blocks) {
    const lines = block.split('\n').filter((l) => l.trim().length > 0);
    if (!lines.length) continue;
    const timingIndex = lines.findIndex((l) => l.includes('-->'));
    if (timingIndex < 0) continue;
    const [from, to] = lines[timingIndex].split('-->');
    const start = parseStamp(from ?? '');
    const end = parseStamp(to ?? '');
    if (start == null || end == null || end <= start) continue;
    const text = lines
      .slice(timingIndex + 1)
      .join('\n')
      .replace(/<[^>]+>/g, '')
      .replace(/&nbsp;/g, ' ')
      .replace(/&amp;/g, '&')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .trim();
    if (text) cues.push({ start, end, text });
  }
  return cues.sort((a, b) => a.start - b.start);
}

export function cueAt(cues: SubtitleCue[], time: number): string | null {
  if (!cues.length) return null;
  let lo = 0;
  let hi = cues.length - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    const cue = cues[mid];
    if (time < cue.start) hi = mid - 1;
    else if (time >= cue.end) lo = mid + 1;
    else return cue.text;
  }
  return null;
}

export function formatClock(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) seconds = 0;
  const total = Math.floor(seconds);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  return h > 0 ? `${h}:${pad(m)}:${pad(s)}` : `${m}:${pad(s)}`;
}