import { CONFIG } from '../config';

export type Range = { low: number; high: number };
export type KeyView = { low: number; high: number };

export const OCTAVE = 12;
/** Two octaves span 24 semitones and map to 25 computer keys, including both endpoints. */
export const KEYBOARD_SPAN = 24;

function clampLow(low: number): number {
  const minLow = CONFIG.keyboardMinMidi;
  const maxLow = CONFIG.keyboardMaxMidi - KEYBOARD_SPAN;
  return Math.min(maxLow, Math.max(minLow, low));
}

/** Center the view on the vocal range, with C at both ends. */
export function defaultView(r: Range): KeyView {
  const center = (r.low + r.high) / 2;
  const preferred = OCTAVE * Math.round((center - OCTAVE) / OCTAVE);
  const low = clampLow(preferred);
  return { low, high: low + KEYBOARD_SPAN };
}

export function offsetView(v: KeyView, semitones: number): KeyView {
  const low = clampLow(v.low + semitones);
  return { low, high: low + KEYBOARD_SPAN };
}

/** Shift by the fewest octaves needed to keep the current phrase cue visible. */
export function offsetForCue(homeView: KeyView, offset: number, midi: number): number {
  const cur = offsetView(homeView, offset);
  if (midi >= cur.low && midi <= cur.high) return cur.low - homeView.low;
  const octaves = midi < cur.low
    ? -Math.ceil((cur.low - midi) / OCTAVE)
    : Math.ceil((midi - cur.high) / OCTAVE);
  return offsetView(cur, octaves * OCTAVE).low - homeView.low;
}
