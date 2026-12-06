import { describe, expect, it } from 'vitest';
import { makeInterval, makePhrase, makeSingle, retryOf, shiftIntoRange, type Range } from './generator';
import { intervalsOf } from './intervals';

function seeded(seed: number) {
  let s = seed;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

const pc = (m: number) => ((m % 12) + 12) % 12; // Pitch class
const R: Range = { low: 55, high: 72 };          // G3–C5

describe('单音 / 短句：音域外的键', () => {
  it('参考键原样；目标音在音域内且音级不变', () => {
    for (let key = 36; key <= 96; key++) {
      const t = makeSingle(R, key);
      expect(t.refActualMidi).toBe(key);
      expect(t.targetMidi).toBeGreaterThanOrEqual(R.low);
      expect(t.targetMidi).toBeLessThanOrEqual(R.high);
      expect(pc(t.targetMidi)).toBe(pc(key));
      expect(t.attempt).toBe(1);
    }
  });

  it('音域内的键：目标音就是这个键', () => {
    for (let key = R.low; key <= R.high; key++) expect(makeSingle(R, key).targetMidi).toBe(key);
  });

  it('例：音域到 C5，按 C6 → 弹 C6、唱 C5', () => {
    const t = makeSingle({ low: 48, high: 72 }, 84);
    expect(t.refActualMidi).toBe(84);
    expect(t.targetMidi).toBe(72);
  });

  it('自动出题只在音域内选音', () => {
    const rng = seeded(1);
    for (let i = 0; i < 500; i++) {
      const t = makeSingle(R, undefined, rng);
      expect(t.targetMidi).toBeGreaterThanOrEqual(R.low);
      expect(t.targetMidi).toBeLessThanOrEqual(R.high);
      expect(t.refActualMidi).toBe(t.targetMidi);
    }
  });

  it('短句：逐音同样的规则，序号从 0 起，共用 phraseId', () => {
    const keys = [84, 60, 43, 67];
    const ts = makePhrase(R, keys);
    expect(ts.map((t) => t.refActualMidi)).toEqual(keys);
    expect(ts.map((t) => t.targetMidi)).toEqual([72, 60, 55, 67]);
    expect(ts.map((t) => t.phraseIndex)).toEqual([0, 1, 2, 3]);
    expect(new Set(ts.map((t) => t.phraseId)).size).toBe(1);
  });

  it('音域窄于一个八度：音级仍不变（目标音可能落在域外最近处）', () => {
    const narrow: Range = { low: 60, high: 64 };
    for (let key = 48; key <= 84; key++) expect(pc(shiftIntoRange(key, narrow))).toBe(pc(key));
  });

  it('uses a supported octave when a narrow range omits the selected pitch class', () => {
    expect(makeSingle({ low: 36, high: 37 }, 46).targetMidi).toBe(46);
    expect(makePhrase({ low: 88, high: 89 }, [90])[0].targetMidi).toBe(78);
    expect(shiftIntoRange(68, { low: 60, high: 64 })).toBe(56);
  });
});

describe('音程', () => {
  it('根音不移八度；根音和目标音都在音域内；target − ref 恒等于 intervalSemitones', () => {
    for (const set of ['scale', 'all'] as const) {
      const rng = seeded(set === 'scale' ? 2 : 3);
      const allowed = intervalsOf(set).map((i) => i.semitones);
      const seen = new Set<number>();
      for (let i = 0; i < 2000; i++) {
        const t = makeInterval(R, 'both', set, 'asc', rng)!;
        expect(t.refActualMidi).toBe(t.refMidi);
        expect(t.targetMidi - t.refMidi!).toBe(t.intervalSemitones);
        expect(t.refMidi!).toBeGreaterThanOrEqual(R.low);
        expect(t.targetMidi).toBeLessThanOrEqual(R.high);
        expect(allowed).toContain(t.intervalSemitones);
        expect(t.assist).toBe('both');
        seen.add(t.intervalSemitones!);
      }
      expect([...seen].sort((a, b) => a - b)).toEqual(allowed);
    }
  });

  it('音程集合：scale 不含小二、小三；all 含', () => {
    expect(intervalsOf('scale').map((i) => i.semitones)).toEqual([2, 4, 5, 7, 9, 11, 12]);
    expect(intervalsOf('all').map((i) => i.semitones)).toEqual([1, 2, 3, 4, 5, 7, 9, 11, 12]);
  });

  it('窄音域不出过宽的音程', () => {
    const narrow: Range = { low: 60, high: 65 };
    const rng = seeded(4);
    const seen = new Set<number>();
    for (let i = 0; i < 1000; i++) {
      const t = makeInterval(narrow, 'root', 'scale', 'asc', rng)!;
      expect(t.intervalSemitones!).toBeLessThanOrEqual(5);
      expect(t.refMidi!).toBeGreaterThanOrEqual(60);
      expect(t.targetMidi).toBeLessThanOrEqual(65);
      seen.add(t.intervalSemitones!);
    }
    expect([...seen].sort((a, b) => a - b)).toEqual([2, 4, 5]);
  });

  it('音域窄到一个音程都放不下：返回 null', () => {
    expect(makeInterval({ low: 60, high: 61 }, 'both', 'scale')).toBeNull();
    expect(makeInterval({ low: 60, high: 61 }, 'both', 'all')).not.toBeNull();
    expect(makeInterval({ low: 60, high: 61 }, 'both', 'scale', 'desc')).toBeNull();
  });

  it('下行：intervalSemitones 为负，target − ref 恒等于它；根音和目标音都在音域内', () => {
    for (const set of ['scale', 'all'] as const) {
      const rng = seeded(set === 'scale' ? 6 : 7);
      const allowed = intervalsOf(set).map((i) => -i.semitones).sort((a, b) => a - b);
      const seen = new Set<number>();
      for (let i = 0; i < 2000; i++) {
        const t = makeInterval(R, 'both', set, 'desc', rng)!;
        expect(t.intervalSemitones!).toBeLessThan(0);
        expect(t.targetMidi - t.refMidi!).toBe(t.intervalSemitones);
        expect(t.refActualMidi).toBe(t.refMidi);
        expect(t.refMidi!).toBeLessThanOrEqual(R.high);
        expect(t.targetMidi).toBeGreaterThanOrEqual(R.low);
        seen.add(t.intervalSemitones!);
      }
      expect([...seen].sort((a, b) => a - b)).toEqual(allowed);
    }
  });

  it('混合：上行、下行都会出，且都在音域内', () => {
    const rng = seeded(8);
    let up = 0;
    let down = 0;
    for (let i = 0; i < 1000; i++) {
      const t = makeInterval(R, 'root', 'scale', 'both', rng)!;
      expect(t.targetMidi - t.refMidi!).toBe(t.intervalSemitones);
      for (const m of [t.refMidi!, t.targetMidi]) {
        expect(m).toBeGreaterThanOrEqual(R.low);
        expect(m).toBeLessThanOrEqual(R.high);
      }
      if (t.intervalSemitones! > 0) up++; else down++;
    }
    expect(up).toBeGreaterThan(300);
    expect(down).toBeGreaterThan(300);
  });
});

describe('重试', () => {
  it('同一目标，attempt 加 1，id 换新', () => {
    const t = makeInterval(R, 'root', 'scale', 'asc', seeded(5))!;
    const again = retryOf(t);
    const third = retryOf(again);
    expect(again).toEqual({ ...t, id: again.id, attempt: 2 });
    expect(again.id).not.toBe(t.id);
    expect(third.attempt).toBe(3);
  });
});
