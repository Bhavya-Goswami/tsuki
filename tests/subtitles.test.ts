import { describe, expect, test } from 'bun:test';
import {
  DEFAULT_SUBTITLE_LOOK,
  SUB_BG_OPACITY,
  SUB_BOTTOM_LIFT,
  SUB_DELAY_LIMIT,
  SUB_SIZE_SCALE,
  captionAt,
  captionMetrics,
  clampDelay,
  delayLabel,
  type SubtitleLook,
} from '../src/player/subtitles';

const CUES = [
  { start: 10, end: 12, text: 'first line' },
  { start: 20, end: 22, text: 'second line' },
];

const BASE = { fontSize: 15, lineHeight: 21, bottom: 138 };
const look = (patch: Partial<SubtitleLook>): SubtitleLook => ({ ...DEFAULT_SUBTITLE_LOOK, ...patch });

describe('captionAt', () => {
  test('returns the cue covering the playhead', () => {
    expect(captionAt(CUES, 11)).toBe('first line');
    expect(captionAt(CUES, 21)).toBe('second line');
  });

  test('returns nothing between cues', () => {
    expect(captionAt(CUES, 15)).toBeNull();
  });

  test('a positive offset shows the caption later', () => {
    // At 10s the first cue would normally be up; delaying by 1s hides it.
    expect(captionAt(CUES, 10, 1)).toBeNull();
    expect(captionAt(CUES, 11, 1)).toBe('first line');
  });

  test('a negative offset shows the caption earlier', () => {
    expect(captionAt(CUES, 9, -1)).toBe('first line');
  });

  test('snaps a fractional offset to the half-second grid', () => {
    expect(captionAt(CUES, 10, 0.7)).toBeNull(); // 0.7 -> 0.5, so it looks up 9.5
    expect(captionAt(CUES, 10, 0.24)).toBe('first line'); // 0.24 -> 0, looks up 10.0
  });

  test('handles an empty cue list', () => {
    expect(captionAt([], 11, 2)).toBeNull();
  });
});

describe('clampDelay', () => {
  test('snaps to half-second steps', () => {
    expect(clampDelay(0.2)).toBe(0);
    expect(clampDelay(0.3)).toBe(0.5);
    expect(clampDelay(1.24)).toBe(1);
  });

  test('clamps to the supported range', () => {
    expect(clampDelay(50)).toBe(SUB_DELAY_LIMIT);
    expect(clampDelay(-50)).toBe(-SUB_DELAY_LIMIT);
  });

  test('treats a non-finite value as no offset', () => {
    expect(clampDelay(Number.NaN)).toBe(0);
    expect(clampDelay(Number.POSITIVE_INFINITY)).toBe(0);
  });
});

describe('delayLabel', () => {
  test('reads as off when there is no offset', () => {
    expect(delayLabel(0)).toBe('Off');
  });

  test('shows the sign and one decimal', () => {
    expect(delayLabel(1.5)).toBe('+1.5s');
    expect(delayLabel(-1)).toBe('-1.0s');
  });
});

describe('captionMetrics', () => {
  test('keeps the base metrics at the default size', () => {
    const metrics = captionMetrics(DEFAULT_SUBTITLE_LOOK, BASE);
    expect(metrics.fontSize).toBe(BASE.fontSize);
    expect(metrics.lineHeight).toBe(BASE.lineHeight);
  });

  test('scales type with the chosen size', () => {
    const xl = captionMetrics(look({ size: 'xl' }), BASE);
    expect(xl.fontSize).toBe(Math.round(BASE.fontSize * SUB_SIZE_SCALE.xl));
    const small = captionMetrics(look({ size: 'small' }), BASE);
    expect(small.fontSize).toBe(Math.round(BASE.fontSize * SUB_SIZE_SCALE.small));
  });

  test('maps the background setting to an opacity', () => {
    expect(captionMetrics(look({ background: 'off' }), BASE).backgroundColor).toContain(`${SUB_BG_OPACITY.off}`);
    expect(captionMetrics(look({ background: 'solid' }), BASE).backgroundColor).toContain(`${SUB_BG_OPACITY.solid}`);
  });

  test('lifts captions by the chosen position', () => {
    expect(captionMetrics(look({ position: 'low' }), BASE).bottom).toBe(BASE.bottom + SUB_BOTTOM_LIFT.low);
    expect(captionMetrics(look({ position: 'high' }), BASE).bottom).toBe(BASE.bottom + SUB_BOTTOM_LIFT.high);
  });

  test('never pushes captions off the bottom or the top', () => {
    expect(captionMetrics(look({ position: 'high' }), { ...BASE, bottom: 0 }).bottom).toBeGreaterThanOrEqual(0);
    expect(captionMetrics(look({ position: 'high' }), { ...BASE, bottom: 900 }).bottom).toBeLessThanOrEqual(340);
  });

  test('falls back to sane values for an unknown preset', () => {
    const metrics = captionMetrics({ size: 'huge', background: 'neon', position: 'sky' } as never, BASE);
    expect(metrics.fontSize).toBe(BASE.fontSize);
    expect(metrics.bottom).toBe(BASE.bottom);
  });
});
