import { PitchDetector } from 'pitchy';
import { CONFIG } from '../config';
import type { PitchFrame } from '../types';

export type PitchAnalyzer = {
  /** Rejected frames keep their measured clarity and RMS for diagnostics. */
  analyze(frame: Float32Array, sampleRate: number, timeMs: number): PitchFrame;
};

/** A full-scale sine wave has RMS 1 / sqrt(2). */
export function rmsOf(buf: Float32Array): number {
  let sum = 0;
  for (let i = 0; i < buf.length; i++) sum += buf[i] * buf[i];
  return Math.sqrt(sum / buf.length);
}

/** Quiet noise can produce a high-clarity peak near sampleRate / fftSize. */
export function isUsablePitch(f0: number, clarity: number, rms: number): boolean {
  return (
    Number.isFinite(f0)
    && clarity >= CONFIG.clarityMin
    && rms >= CONFIG.rmsMin
    && f0 >= CONFIG.f0MinHz
    && f0 <= CONFIG.f0MaxHz
  );
}

export function createPitchAnalyzer(size: number = CONFIG.fftSize): PitchAnalyzer {
  const detector = PitchDetector.forFloat32Array(size);
  detector.clarityThreshold = CONFIG.pitchPeakThreshold;
  const lowPassed = new Float32Array(size);
  return {
    analyze(frame, sampleRate, timeMs) {
      const rms = rmsOf(frame);
      const [f0, clarity] = detector.findPitch(frame, sampleRate);
      if (rms >= CONFIG.rmsMin && clarity < CONFIG.clarityMin) {
        // Broadband noise can mask a soft hum. Retry below the top of the supported pitch range.
        const gain = 1 - Math.exp(-2 * Math.PI * CONFIG.f0MaxHz / sampleRate);
        let sample = frame[0];
        for (let i = 0; i < frame.length; i++) {
          sample += gain * (frame[i] - sample);
          lowPassed[i] = sample;
        }
        const bandRms = rmsOf(lowPassed);
        if (bandRms >= CONFIG.rmsMin) {
          const [bandF0, bandClarity] = detector.findPitch(lowPassed, sampleRate);
          if (isUsablePitch(bandF0, bandClarity, bandRms)) {
            return { f0: bandF0, clarity: bandClarity, rms, timeMs, rawF0: f0 };
          }
        }
      }
      return { f0: isUsablePitch(f0, clarity, rms) ? f0 : null, clarity, rms, timeMs, rawF0: f0 };
    },
  };
}

export const midiOf = (f0: number) => 69 + 12 * Math.log2(f0 / 440);

const NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
/** midi 60 → "C4" */
export function noteName(midi: number): string {
  const m = Math.round(midi);
  return `${NAMES[((m % 12) + 12) % 12]}${Math.floor(m / 12) - 1}`;
}
