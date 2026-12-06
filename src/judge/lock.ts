// Frame timestamps drive the lock. See docs/lock-walkthrough.md for worked examples.
import { midiOf } from '../audio/pitch';
import { CONFIG } from '../config';
import type { LockResult, NoLockReason } from '../types';
import type { CreateLocker } from './types';

type Sample = {
  cents: number;        // Signed deviation used for grading, folded when octaves are ignored.
  rawSemitones: number; // Preserve octave errors for reporting and phrase release detection.
  timeMs: number;
};

function median(xs: number[]): number {
  const sorted = [...xs].sort((a, b) => a - b);
  const mid = sorted.length >> 1;
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

export function gradeOf(cents: number): LockResult['grade'] {
  const abs = Math.abs(cents);
  if (abs <= CONFIG.inTuneCents) return 'inTune';
  if (abs <= CONFIG.closeCents) return 'close';
  return 'off';
}

export const createLocker: CreateLocker = (target, ignoreOctave, listenStartMs) => {
  let runStartMs: number | null = null;
  let windowSamples: Sample[] = [];
  // Keep the last valid pitch across silence for the timeout result.
  let lastValid: Sample | null = null;
  let lastTimeMs: number | null = null;
  let done = false;

  // These counters explain timeouts.
  let validFrames = 0;
  let voicedMs = 0;
  let prevFrameMs: number | null = null;
  let longestRunMs = 0;
  let sawUnstable = false;
  let minUnstableSpread = Infinity;

  const resetRun = () => {
    runStartMs = null;
    windowSamples = [];
  };

  const spreadCents = (): number => {
    if (!windowSamples.length) return 0;
    const cents = windowSamples.map((s) => s.cents);
    return Math.max(...cents) - Math.min(...cents);
  };

  return {
    onFrame(frame) {
      if (done) return null;
      const prevMs = prevFrameMs;
      prevFrameMs = frame.timeMs;

      if (frame.f0 == null || frame.clarity < CONFIG.clarityMin) {
        // Brief gaps from consonants or breath can belong to the same sung note.
        const tolerated =
          CONFIG.dropoutToleranceMs > 0
          && lastTimeMs != null
          && frame.timeMs - lastTimeMs <= CONFIG.dropoutToleranceMs;
        if (!tolerated) resetRun();
        return null;
      }

      // A long gap between valid frames can also indicate a suspended tab.
      if (lastTimeMs != null && frame.timeMs - lastTimeMs > CONFIG.maxFrameGapMs) {
        resetRun();
      }

      const d = midiOf(frame.f0) - target.targetMidi;
      // Folding near a tritone can flip between -600 and +600 cents and prevent a lock.
      const judged = ignoreOctave ? d - 12 * Math.round(d / 12) : d;
      const sample: Sample = { cents: judged * 100, rawSemitones: d, timeMs: frame.timeMs };

      if (runStartMs == null) runStartMs = frame.timeMs;
      windowSamples.push(sample);
      const cutoff = frame.timeMs - CONFIG.lockWindowMs;
      windowSamples = windowSamples.filter((s) => s.timeMs >= cutoff);
      lastValid = sample;
      lastTimeMs = frame.timeMs;

      // A valid frame accounts for the interval since the preceding frame.
      validFrames++;
      if (prevMs != null && frame.timeMs - prevMs <= CONFIG.maxFrameGapMs) voicedMs += frame.timeMs - prevMs;
      const runMs = frame.timeMs - runStartMs;
      longestRunMs = Math.max(longestRunMs, runMs);

      // Measure duration from the start of the run. With timer jitter, samples in
      // the sliding window can span less than lockWindowMs even after a long hold.
      const longEnough = runMs >= CONFIG.lockWindowMs;
      const enoughFrames = windowSamples.length >= CONFIG.lockMinFrames;
      const spread = spreadCents();
      const stable = spread < CONFIG.lockSpreadCents;
      if (longEnough && enoughFrames && !stable) {
        sawUnstable = true;
        minUnstableSpread = Math.min(minUnstableSpread, spread);
      }
      if (!(longEnough && enoughFrames && stable)) return null;

      done = true;
      const cents = median(windowSamples.map((s) => s.cents));
      return {
        targetId: target.id,
        cents,
        rawSemitones: median(windowSamples.map((s) => s.rawSemitones)),
        grade: gradeOf(cents),
        timeToLockMs: frame.timeMs - listenStartMs, // Includes the time the singer took to start.
        ignoreOctave,
        longestRunMs,
      };
    },

    timeout() {
      const noLockReason: NoLockReason =
        validFrames === 0 ? 'silent'
        : sawUnstable ? 'unstable'
        : voicedMs >= CONFIG.lockWindowMs ? 'interrupted'
        : 'tooShort';
      return {
        targetId: target.id,
        cents: lastValid ? lastValid.cents : NaN,
        rawSemitones: lastValid ? lastValid.rawSemitones : NaN,
        grade: 'noLock',
        timeToLockMs: null,
        ignoreOctave,
        longestRunMs,
        noLockReason,
        minSpreadCents: noLockReason === 'unstable' ? minUnstableSpread : undefined,
      };
    },

    peek() {
      return {
        runMs: runStartMs != null && lastTimeMs != null ? lastTimeMs - runStartMs : 0,
        spreadCents: spreadCents(),
        frames: windowSamples.length,
      };
    },
  };
};
