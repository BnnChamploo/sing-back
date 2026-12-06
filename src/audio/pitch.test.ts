import { describe, expect, it } from 'vitest';
import { CONFIG } from '../config';
import { createPitchAnalyzer, isUsablePitch, midiOf, rmsOf } from './pitch';

const SR = 48000;
const N = CONFIG.fftSize;

function lcg(seed: number) {
  let s = seed;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return (s / 4294967296) * 2 - 1;
  };
}
const noise = (amp: number, seed: number) => {
  const r = lcg(seed);
  return Float32Array.from({ length: N }, () => amp * r());
};
const sine = (hz: number, amp: number) =>
  Float32Array.from({ length: N }, (_, i) => amp * Math.sin((2 * Math.PI * hz * i) / SR));

const analyze = (buf: Float32Array) => createPitchAnalyzer().analyze(buf, SR, 0);

describe('pitch guards', () => {
  it('正常的 C4 帧有效，并带 rms', () => {
    const f = analyze(sine(261.6256, 0.1));
    expect(f.f0).not.toBeNull();
    expect(f.f0!).toBeCloseTo(261.63, 1);
    expect(f.rms).toBeCloseTo(0.1 / Math.SQRT2, 2);
  });

  it.each([36, 37])('detects low calibration note MIDI %i', (midi) => {
    const hz = 440 * 2 ** ((midi - 69) / 12);
    const frame = analyze(sine(hz, 0.1));
    expect(frame.f0).not.toBeNull();
    expect(midiOf(frame.f0!)).toBeCloseTo(midi, 1);
  });

  it.each([44100, 48000, 96000, 192000])('recovers a soft D3 under broadband noise at %i Hz', (rate) => {
    const size = N * 2 ** Math.ceil(Math.log2(Math.max(1, rate / SR)));
    const analyzer = createPitchAnalyzer(size);
    const random = lcg(123);
    const hz = 440 * 2 ** ((50 - 69) / 12);
    for (let ms = 0; ms <= CONFIG.lockWindowMs; ms += CONFIG.frameIntervalMs) {
      const buf = Float32Array.from({ length: size }, (_, i) =>
        0.013 * Math.sin(2 * Math.PI * hz * (ms / 1000 + i / rate)) + 0.01 * random());
      const result = analyzer.analyze(buf, rate, ms);
      expect(result.f0).not.toBeNull();
      expect(Math.abs(midiOf(result.f0!) - 50)).toBeLessThan(0.2);
      expect(result.clarity).toBeGreaterThanOrEqual(CONFIG.clarityMin);
    }
  });

  it.each([
    [0, 0], [146.83, 0.002], [50, 0.04], [60, 0.04], [2000, 0.04],
  ])('rejects noise mixed with %i Hz at amplitude %f', (hz, amplitude) => {
    const analyzer = createPitchAnalyzer();
    const random = lcg(123);
    for (let ms = 0; ms <= CONFIG.lockWindowMs; ms += CONFIG.frameIntervalMs) {
      const buf = Float32Array.from({ length: N }, (_, i) =>
        amplitude * Math.sin(2 * Math.PI * hz * (ms / 1000 + i / SR)) + 0.025 * random());
      const result = analyzer.analyze(buf, SR, ms);
      expect(result.rms).toBeGreaterThan(CONFIG.rmsMin);
      expect(result.f0).toBeNull();
    }
  });

  it('近静音的噪声帧无效', () => {
    const f = analyze(noise(0.001, 1));
    expect(f.rms).toBeLessThan(CONFIG.rmsMin);
    expect(f.f0).toBeNull();
  });

  it('23.4 Hz 假音高帧无效：静音噪声被检测器报成下限频率且 clarity ≥ 0.9', () => {
    // Seed 7 yields a false peak near 23.4 Hz with clarity around 0.94.
    const quiet = analyze(noise(0.001, 7));
    expect(quiet.clarity).toBeGreaterThanOrEqual(CONFIG.clarityMin);
    expect(quiet.rms).toBeLessThan(CONFIG.rmsMin);
    expect(quiet.f0).toBeNull();
    // Raising the gain isolates the frequency guard.
    const loud = analyze(noise(0.1, 7));
    expect(loud.clarity).toBeGreaterThanOrEqual(CONFIG.clarityMin);
    expect(loud.rms).toBeGreaterThanOrEqual(CONFIG.rmsMin);
    expect(loud.f0).toBeNull();
  });

  it.each([50, 60])('rejects %i Hz mains hum at sufficient clarity and level', (hz) => {
    const f = analyze(sine(hz, 0.3));
    expect(f.clarity).toBeGreaterThanOrEqual(CONFIG.clarityMin);
    expect(f.rms).toBeGreaterThanOrEqual(CONFIG.rmsMin);
    expect(f.f0).toBeNull();
  });

  it('音量太小的 C4、高于上限的 2000 Hz 无效', () => {
    expect(analyze(sine(261.6256, 0.003)).f0).toBeNull();
    expect(analyze(sine(2000, 0.1)).f0).toBeNull();
  });

  it('isUsablePitch：逐条边界', () => {
    const ok = { f0: 261.63, clarity: 0.95, rms: 0.05 };
    expect(isUsablePitch(ok.f0, ok.clarity, ok.rms)).toBe(true);
    expect(isUsablePitch(23.4, ok.clarity, ok.rms)).toBe(false);
    expect(isUsablePitch(CONFIG.f0MinHz, ok.clarity, ok.rms)).toBe(true);
    expect(isUsablePitch(CONFIG.f0MinHz - 0.1, ok.clarity, ok.rms)).toBe(false);
    expect(isUsablePitch(CONFIG.f0MaxHz, ok.clarity, ok.rms)).toBe(true);
    expect(isUsablePitch(CONFIG.f0MaxHz + 0.1, ok.clarity, ok.rms)).toBe(false);
    expect(isUsablePitch(ok.f0, ok.clarity, CONFIG.rmsMin)).toBe(true);
    expect(isUsablePitch(ok.f0, ok.clarity, CONFIG.rmsMin - 0.0001)).toBe(false);
    expect(isUsablePitch(ok.f0, CONFIG.clarityMin - 0.01, ok.rms)).toBe(false);
    expect(isUsablePitch(0, 0, ok.rms)).toBe(false); // Pitchy returns (0, 0) when it finds no peak.
  });

  it('C5 强二次谐波合成用例（二次谐波振幅 = 4.8 × 基频）：k=0.90 误报高八度 C6，k=0.93 正确报 C5', () => {
    const f0 = 523.2511; // C5
    // A 4.8:1 amplitude ratio puts the half-period NSDF peak near 0.917, between the two thresholds.
    const richC5 = Float32Array.from(
      { length: N },
      (_, i) => 0.05 * Math.cos((2 * Math.PI * f0 * i) / SR) + 0.24 * Math.cos((4 * Math.PI * f0 * i) / SR),
    );
    const saved = CONFIG.pitchPeakThreshold;
    try {
      (CONFIG as { pitchPeakThreshold: number }).pitchPeakThreshold = 0.9;
      const under090 = createPitchAnalyzer().analyze(richC5, SR, 0);
      expect(midiOf(under090.f0!)).toBeCloseTo(84, 1);
    } finally {
      (CONFIG as { pitchPeakThreshold: number }).pitchPeakThreshold = saved;
    }
    expect(CONFIG.pitchPeakThreshold).toBe(0.93);
    const under093 = analyze(richC5);
    expect(midiOf(under093.f0!)).toBeCloseTo(72, 1);

    // At 5.5:1 the half-period peak reaches about 0.936, enough to select the upper octave again.
    const extremeC5 = Float32Array.from(
      { length: N },
      (_, i) => 0.05 * Math.cos((2 * Math.PI * f0 * i) / SR) + 0.275 * Math.cos((4 * Math.PI * f0 * i) / SR),
    );
    expect(midiOf(analyze(extremeC5).f0!)).toBeCloseTo(84, 1);
  });

  it('rmsOf', () => {
    expect(rmsOf(new Float32Array(N))).toBe(0);
    expect(rmsOf(new Float32Array(N).fill(0.5))).toBeCloseTo(0.5, 6);
  });
});
