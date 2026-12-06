import { describe, expect, it } from 'vitest';
import { pianoKey } from './pianoGeometry';

describe('piano geometry', () => {
  it('centers black keys on a shared white-key seam', () => {
    for (let midi = 36; midi < 96; midi++) {
      const key = pianoKey(midi);
      if (!key.black) continue;
      const previous = pianoKey(midi - 1);
      const next = pianoKey(midi + 1);
      expect(key.left + key.width / 2).toBeCloseTo(previous.left + previous.width);
      expect(key.left + key.width / 2).toBeCloseTo(next.left);
    }
  });

  it('keeps both endpoints of each chromatic 25-key view intact', () => {
    for (let low = 48; low < 60; low++) {
      const keys = Array.from({ length: 25 }, (_, offset) => pianoKey(low + offset));
      const start = keys[0].left;
      const end = keys[24].left + keys[24].width;
      expect(end - start).toBeCloseTo(14 + keys[0].width);
      for (const key of keys) {
        expect(key.left).toBeGreaterThanOrEqual(start);
        expect(key.left + key.width).toBeLessThanOrEqual(end);
      }
    }
  });
});
