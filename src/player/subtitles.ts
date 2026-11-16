import { cueAt, type SubtitleCue } from './types';

/**
 * Scraped captions rarely line up with the video by more than a fraction of a
 * second, and every release is off by a different amount. These are the knobs
 * that fix that, kept as discrete steps so the setting is easy to describe.
 */

export const SUB_SIZE_SCALE = { small: 0.85, medium: 1, large: 1.25, xl: 1.5 } as const;
export type SubtitleSize = keyof typeof SUB_SIZE_SCALE;

export const SUB_BG_OPACITY = { off: 0, soft: 0.62, solid: 0.9 } as const;
export type SubtitleBackground = keyof typeof SUB_BG_OPACITY;

/** Extra lift off the bottom, on top of whatever the player already reserves. */
export const SUB_BOTTOM_LIFT = { low: 0, medium: 34, high: 76 } as const;
export type SubtitlePosition = keyof typeof SUB_BOTTOM_LIFT;

export const SUB_DELAY_STEP = 0.5;
export const SUB_DELAY_LIMIT = 5;

export interface SubtitleLook {
  size: SubtitleSize;
  background: SubtitleBackground;
  position: SubtitlePosition;
  /** Positive shows captions later, negative earlier. */
  delay: number;
}

export const DEFAULT_SUBTITLE_LOOK: SubtitleLook = {
  size: 'medium',
  background: 'soft',
  position: 'low',
  delay: 0,
};

/** Snaps to the half-second grid and keeps the value inside the usable range. */
export function clampDelay(delay: number): number {
  if (!Number.isFinite(delay)) return 0;
  const stepped = Math.round(delay / SUB_DELAY_STEP) * SUB_DELAY_STEP;
  return Math.min(SUB_DELAY_LIMIT, Math.max(-SUB_DELAY_LIMIT, Number(stepped.toFixed(1))));
}

export function delayLabel(delay: number): string {
  const value = clampDelay(delay);
  if (value === 0) return 'Off';
  return `${value > 0 ? '+' : ''}${value.toFixed(1)}s`;
}

/** Lookup shifted by the user's sync offset. */
export function captionAt(cues: SubtitleCue[], time: number, delay = 0): string | null {
  return cueAt(cues, time - clampDelay(delay));
}

export interface CaptionBase {
  fontSize: number;
  lineHeight: number;
  bottom: number;
}

export interface CaptionMetrics extends CaptionBase {
  backgroundColor: string;
}

/** Scales the player's default caption box by the chosen size and position. */
export function captionMetrics(look: SubtitleLook, base: CaptionBase): CaptionMetrics {
  const scale = SUB_SIZE_SCALE[look.size] ?? 1;
  const opacity = SUB_BG_OPACITY[look.background] ?? SUB_BG_OPACITY.soft;
  return {
    fontSize: Math.round(base.fontSize * scale),
    lineHeight: Math.round(base.lineHeight * scale),
    backgroundColor: `rgba(4,4,8,${opacity})`,
    // Never let a large lift push captions off the top of a short viewport.
    bottom: Math.max(0, Math.min(base.bottom + (SUB_BOTTOM_LIFT[look.position] ?? 0), 340)),
  };
}
