import { midiOf } from '../audio/pitch';
import { CONFIG } from '../config';
import { createLocker } from '../judge/lock';
import type { Locker } from '../judge/types';
import type { PitchFrame, Target } from '../types';
import { isVocalNote } from './vocalRange';

const PROBE: Target = { id: -1, exercise: 'single', targetMidi: 60, refActualMidi: 60 };

export type CaptureReading =
  | { kind: 'waiting' | 'quiet' | 'unclear' | 'lowClarity' | 'outside' | 'unstable' | 'interrupted' }
  | { kind: 'higher' | 'captured'; midi: number }
  | { kind: 'holding'; elapsedMs: number };

/** One listener per endpoint. Only pitches eligible for that endpoint accumulate hold time. */
export function createRangeCapture(minimumMidi: number | null) {
  let locker: Locker | null = null;
  let lastVoicedAt: number | null = null;

  return (frame: PitchFrame): CaptureReading => {
    if (frame.f0 == null) {
      locker?.onFrame(frame);
      if (frame.rms < CONFIG.rmsMin) return { kind: 'quiet' };
      const candidate = frame.rawF0;
      if (candidate == null || !Number.isFinite(candidate) || candidate <= 0) return { kind: 'unclear' };
      if (frame.clarity < CONFIG.clarityMin) return { kind: 'lowClarity' };
      return { kind: 'outside' };
    }

    const midi = Math.round(midiOf(frame.f0));
    if (!isVocalNote(midi) || (minimumMidi != null && midi < minimumMidi)) {
      locker = null;
      lastVoicedAt = null;
      return minimumMidi != null && isVocalNote(midi) ? { kind: 'higher', midi: minimumMidi } : { kind: 'outside' };
    }

    locker ??= createLocker(PROBE, false, frame.timeMs);
    const interrupted = lastVoicedAt != null && frame.timeMs - lastVoicedAt > CONFIG.maxFrameGapMs;
    lastVoicedAt = frame.timeMs;
    const result = locker.onFrame(frame);
    if (result) return { kind: 'captured', midi: Math.round(PROBE.targetMidi + result.rawSemitones) };
    const peek = locker.peek?.();
    if (!peek) return { kind: 'waiting' };
    if (interrupted || (peek.runMs >= CONFIG.lockWindowMs && peek.frames < CONFIG.lockMinFrames)) return { kind: 'interrupted' };
    if (peek.spreadCents >= CONFIG.lockSpreadCents) return { kind: 'unstable' };
    return { kind: 'holding', elapsedMs: peek.runMs };
  };
}
