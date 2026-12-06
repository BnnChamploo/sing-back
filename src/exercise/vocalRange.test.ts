import { describe, expect, it } from 'vitest';
import { isVocalRange, parseRangeOption } from './vocalRange';

describe('range calibration', () => {
  it('clearing either select leaves the range incomplete', () => {
    const blank = parseRangeOption('');
    expect(blank).toBeNull();
    expect(isVocalRange({ low: blank, high: 72 })).toBe(false);
    expect(isVocalRange({ low: 48, high: blank })).toBe(false);
  });

  it('accepts the manual range and higher detected notes', () => {
    expect(isVocalRange({ low: parseRangeOption('36'), high: parseRangeOption('84') })).toBe(true);
    expect(isVocalRange({ low: 85, high: 89 })).toBe(true);
  });

  it('requires ordered integer notes within the calibration limits', () => {
    expect(isVocalRange({ low: 35, high: 72 })).toBe(false);
    expect(isVocalRange({ low: 48, high: 90 })).toBe(false);
    expect(isVocalRange({ low: 48.5, high: 72 })).toBe(false);
    expect(isVocalRange({ low: 60, high: 60 })).toBe(false);
    expect(isVocalRange({ low: 60, high: 55 })).toBe(false);
  });
});
