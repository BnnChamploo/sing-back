import { midiOf } from '../audio/pitch';
import { CONFIG } from '../config';
import type { PitchFrame } from '../types';

export type RangeNotePreview = {
  timeMs: number;
  observed: number | null;
  midi: number | null;
};

export function updateRangeNotePreview(previous: RangeNotePreview | null, frame: PitchFrame): RangeNotePreview {
  const observed = frame.f0 == null ? null : Math.round(midiOf(frame.f0));
  const gap = previous == null ? Infinity : frame.timeMs - previous.timeMs;
  let midi = null;

  if (previous && observed != null && gap > 0 && gap <= CONFIG.maxFrameGapMs) {
    if (observed === previous.observed || observed === previous.midi) {
      midi = observed;
    } else if (previous.observed === previous.midi) {
      // Keep the last confirmed note through one conflicting frame.
      midi = previous.midi;
    }
  }
  return { timeMs: frame.timeMs, observed, midi };
}
