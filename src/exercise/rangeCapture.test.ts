import { describe, expect, it } from 'vitest';
import type { PitchFrame } from '../types';
import { createRangeCapture } from './rangeCapture';

const tone = (midi: number, timeMs: number): PitchFrame => ({
  f0: 440 * 2 ** ((midi - 69) / 12), clarity: 1, rms: 0.1, timeMs,
});

describe('automatic vocal range capture', () => {
  it('captures a held low note, waits through the sustained low, and captures the high note without a pause', () => {
    const low = createRangeCapture(null);
    for (let t = 0; t < 300; t += 50) {
      expect(low(tone(48, t))).toEqual({ kind: 'holding', elapsedMs: t });
    }
    expect(low(tone(48, 300))).toEqual({ kind: 'captured', midi: 48 });

    const high = createRangeCapture(51);
    for (let t = 350; t < 3000; t += 50) {
      expect(high(tone(49, t))).toEqual({ kind: 'higher', midi: 51 });
    }
    for (let t = 3000; t < 3300; t += 50) {
      expect(high(tone(51, t))).toEqual({ kind: 'holding', elapsedMs: t - 3000 });
    }
    expect(high(tone(51, 3300))).toEqual({ kind: 'captured', midi: 51 });
  });

  it('distinguishes quiet, unclear, out-of-range, interrupted and unsteady input', () => {
    const capture = createRangeCapture(null);
    const silent = { f0: null, rms: 0, clarity: 0, timeMs: 0 };
    expect(capture(silent).kind).toBe('quiet');
    expect(capture({ ...silent, timeMs: 50, rms: 0.03 }).kind).toBe('unclear');
    expect(capture({ ...silent, timeMs: 75, rms: 0.03, rawF0: 146.8, clarity: 0.86 }).kind).toBe('lowClarity');
    expect(capture({ ...silent, timeMs: 100, rms: 0.03, clarity: 1, rawF0: 50 }).kind).toBe('outside');
    expect(capture(tone(60, 150)).kind).toBe('holding');
    expect(capture(tone(60, 400)).kind).toBe('interrupted');
    for (let t = 450; t <= 3450; t += 50) {
      expect(capture(tone(t % 100 ? 60.5 : 60, t)).kind).toBe('unstable');
    }
  });
});
