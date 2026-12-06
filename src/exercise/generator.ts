import type { Assist, Target } from '../types';
import { intervalsOf, type IntervalDirection, type IntervalSet } from './intervals';
import { isVocalNote, type Range } from './vocalRange';

export type { Range } from './vocalRange';
/** Uniform draw in [0, 1). */
type Rng = () => number;

let nextId = 1;
const randInt = (lo: number, hi: number, rng: Rng) => lo + Math.floor(rng() * (hi - lo + 1));

/** If the range omits a pitch class, choose its nearest supported octave. */
export function shiftIntoRange(midi: number, r: Range): number {
  let m = midi;
  while (m < r.low) m += 12;
  while (m > r.high) m -= 12;
  if (m < r.low) {
    const up = m + 12;
    if (!isVocalNote(m) || (isVocalNote(up) && up - r.high < r.low - m)) m = up;
  }
  return m;
}

/** Play the selected key in its original octave and score the octave-adjusted target. */
export function makeSingle(r: Range, midi?: number, rng: Rng = Math.random): Target {
  const key = midi ?? randInt(r.low, r.high, rng);
  return {
    id: nextId++,
    exercise: 'single',
    targetMidi: shiftIntoRange(key, r),
    refActualMidi: key,
    attempt: 1,
  };
}

export function makePhrase(r: Range, midis: number[]): Target[] {
  const phraseId = `p${nextId++}`;
  return midis.map((m, i) => ({
    id: nextId++,
    exercise: 'phrase',
    targetMidi: shiftIntoRange(m, r),
    refActualMidi: m,
    phraseIndex: i,
    phraseId,
    attempt: 1,
  }));
}

/** Choose a root and target that both fit the range. Return null if no interval fits. */
export function makeInterval(
  r: Range,
  assist: Assist,
  set: IntervalSet,
  direction: IntervalDirection = 'asc',
  rng: Rng = Math.random,
): Target | null {
  const pool = intervalsOf(set).filter((iv) => iv.semitones <= r.high - r.low);
  if (!pool.length) return null;
  const iv = pool[randInt(0, pool.length - 1, rng)];
  const down = direction === 'desc' || (direction === 'both' && rng() < 0.5);
  // Fixed directions preserve the seeded sequence by skipping the random direction draw.
  const root = down ? randInt(r.low + iv.semitones, r.high, rng) : randInt(r.low, r.high - iv.semitones, rng);
  const signed = down ? -iv.semitones : iv.semitones;
  return {
    id: nextId++,
    exercise: 'interval',
    targetMidi: root + signed,
    refMidi: root,
    refActualMidi: root,
    intervalSemitones: signed,
    assist,
    attempt: 1,
  };
}

export function retryOf(t: Target): Target {
  return { ...t, id: nextId++, attempt: (t.attempt ?? 1) + 1 };
}
