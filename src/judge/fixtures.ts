// Synthetic pitch frames for tests and examples in docs/lock-walkthrough.md.
import type { PitchFrame } from '../types';

export const freqOf = (midi: number) => 440 * Math.pow(2, (midi - 69) / 12);

type Opts = { startMs?: number; stepMs?: number; clarity?: number };

const VOICED_RMS = 0.1;
const SILENT_RMS = 0.001;

export function steady(midi: number, durMs: number, centsOffset = 0, o: Opts = {}): PitchFrame[] {
  const { startMs = 0, stepMs = 50, clarity = 0.97 } = o;
  const f0 = freqOf(midi + centsOffset / 100);
  const out: PitchFrame[] = [];
  for (let t = startMs; t <= startMs + durMs; t += stepMs) out.push({ f0, clarity, rms: VOICED_RMS, timeMs: t });
  return out;
}

export function silence(durMs: number, o: Opts = {}): PitchFrame[] {
  const { startMs = 0, stepMs = 50, clarity = 0.5 } = o;
  const out: PitchFrame[] = [];
  for (let t = startMs; t <= startMs + durMs; t += stepMs) out.push({ f0: null, clarity, rms: SILENT_RMS, timeMs: t });
  return out;
}

export function wobble(midi: number, durMs: number, ampCents: number, o: Opts = {}): PitchFrame[] {
  const { startMs = 0, stepMs = 50, clarity = 0.97 } = o;
  const out: PitchFrame[] = [];
  let i = 0;
  for (let t = startMs; t <= startMs + durMs; t += stepMs, i++) {
    const c = i % 2 === 0 ? ampCents : -ampCents;
    out.push({ f0: freqOf(midi + c / 100), clarity, rms: VOICED_RMS, timeMs: t });
  }
  return out;
}

const JITTER_STEPS = [52, 48, 57, 50, 58, 49, 55, 51];

/** Use repeatable timer jitter in place of the caller-supplied step. */
export function jittered(midi: number, durMs: number, centsOffset = 0, o: Opts = {}): PitchFrame[] {
  const { startMs = 0, clarity = 0.97 } = o;
  const f0 = freqOf(midi + centsOffset / 100);
  const out: PitchFrame[] = [];
  let i = 0;
  for (let t = startMs; t <= startMs + durMs; t += JITTER_STEPS[i++ % JITTER_STEPS.length]) {
    out.push({ f0, clarity, rms: VOICED_RMS, timeMs: t });
  }
  return out;
}

export function glide(midi: number, durMs: number, fromCents: number, toCents: number, o: Opts = {}): PitchFrame[] {
  const { startMs = 0, stepMs = 50, clarity = 0.97 } = o;
  const out: PitchFrame[] = [];
  for (let t = startMs; t <= startMs + durMs; t += stepMs) {
    const c = fromCents + ((toCents - fromCents) * (t - startMs)) / durMs;
    out.push({ f0: freqOf(midi + c / 100), clarity, rms: VOICED_RMS, timeMs: t });
  }
  return out;
}

export function lowClarity(midi: number, durMs: number, o: Opts = {}): PitchFrame[] {
  return steady(midi, durMs, 0, { ...o, clarity: o.clarity ?? 0.8 });
}

export function choppy(midi: number, durMs: number, onFrames: number, offFrames: number, o: Opts = {}): PitchFrame[] {
  const { startMs = 0, stepMs = 50, clarity = 0.97 } = o;
  const f0 = freqOf(midi);
  const out: PitchFrame[] = [];
  let i = 0;
  for (let t = startMs; t <= startMs + durMs; t += stepMs, i++) {
    const on = i % (onFrames + offFrames) < onFrames;
    out.push(on ? { f0, clarity, rms: VOICED_RMS, timeMs: t } : { f0: null, clarity: 0.5, rms: SILENT_RMS, timeMs: t });
  }
  return out;
}

/** Each segment supplies its own timestamps. */
export const concat = (...parts: PitchFrame[][]): PitchFrame[] => parts.flat();
