import type { LockResult, Target } from '../types';

/** Suggest the adjacent phrase note a singer may have sung. Prefer the next note when both match. */
export function phraseStepHint(targets: Target[], results: LockResult[], i: number): 'next' | 'previous' | null {
  const r = results[i];
  const t = targets[i];
  if (!r || !t || r.grade === 'noLock' || !Number.isFinite(r.rawSemitones)) return null;
  const dist = (semitones: number) =>
    Math.abs(r.ignoreOctave ? semitones - 12 * Math.round(semitones / 12) : semitones);
  if (dist(r.rawSemitones) < 2.5) return null;
  const sung = t.targetMidi + r.rawSemitones;
  const near = (other: Target | undefined) => other != null && dist(sung - other.targetMidi) <= 1;
  if (near(targets[i + 1])) return 'next';
  if (near(targets[i - 1])) return 'previous';
  return null;
}
