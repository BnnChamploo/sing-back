// Handcrafted lock results for phrase alignment examples.
import { describe, expect, it } from 'vitest';
import type { LockResult, Target } from '../types';
import { phraseStepHint } from './phraseHint';

const phrase = (midis: number[]): Target[] =>
  midis.map((m, i) => ({ id: i + 1, exercise: 'phrase', targetMidi: m, refActualMidi: m, phraseIndex: i }));

const locked = (rawSemitones: number, ignoreOctave = false): LockResult => ({
  targetId: 0, cents: rawSemitones * 100, rawSemitones, grade: 'off', timeToLockMs: 500, ignoreOctave, longestRunMs: 300,
});
const noLock: LockResult = {
  targetId: 0, cents: NaN, rawSemitones: NaN, grade: 'noLock', timeToLockMs: null, ignoreOctave: false,
  longestRunMs: 0, noLockReason: 'silent',
};

describe('phraseStepHint', () => {
  const C_E_C = phrase([60, 64, 60]);

  it('真嗓测试里的情况：C4 E4 C4 得到 +487 / −376 / 未锁定 → 前两个音都吻合下一个音', () => {
    const results = [locked(4.87), locked(-3.76), noLock];
    expect(phraseStepHint(C_E_C, results, 0)).toBe('next');
    expect(phraseStepHint(C_E_C, results, 1)).toBe('next'); // Both neighbors are C4.
    expect(phraseStepHint(C_E_C, results, 2)).toBeNull();
  });

  it('吻合上一个音', () => {
    const ts = phrase([60, 64, 67]);
    expect(phraseStepHint(ts, [locked(0), locked(-4.2), locked(0)], 1)).toBe('previous');
  });

  it('偏差不到 2.5 个半音：不提示（相邻音本来就近的短句不误报）', () => {
    const ts = phrase([60, 62, 64]);
    expect(phraseStepHint(ts, [locked(2.1), locked(0), locked(0)], 0)).toBeNull();
  });

  it('偏差大但不靠近任何相邻目标：不提示', () => {
    expect(phraseStepHint(C_E_C, [locked(7), locked(0), locked(0)], 0)).toBeNull();
  });

  it('ignoreOctave 开：按音级比较', () => {
    expect(phraseStepHint(C_E_C, [locked(-8, true), locked(0, true), locked(0, true)], 0)).toBe('next');
    expect(phraseStepHint(C_E_C, [locked(-12, true), locked(0, true), locked(0, true)], 0)).toBeNull();
  });
});
