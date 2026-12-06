import { afterEach, expect, it, vi } from 'vitest';
import { CONFIG } from '../config';
import { createLocker } from '../judge/lock';
import { openMic } from './mic';
import { load } from './piano';
import { createPitchAnalyzer } from './pitch';

type SampleCallbacks = { onload: () => void; onerror: (error: Error) => void };
const samples = vi.hoisted(() => ({ requests: [] as SampleCallbacks[], dispose: vi.fn() }));

vi.mock('tone', () => ({
  Sampler: class {
    constructor(callbacks: SampleCallbacks) { samples.requests.push(callbacks); }
    toDestination() { return this; }
    dispose() { samples.dispose(); }
  },
}));

afterEach(() => vi.unstubAllGlobals());

it('shares a pending sample load and starts a fresh load after a failure', async () => {
  const first = load();
  expect(load()).toBe(first);
  samples.requests[0].onerror(new Error('sample unavailable'));
  await expect(first).rejects.toThrow('sample unavailable');
  expect(samples.dispose).toHaveBeenCalledTimes(1);

  const retry = load();
  expect(samples.requests).toHaveLength(2);
  samples.requests[1].onload();
  await retry;
  expect(load()).toBe(retry);
});

it('releases a granted stream and its context if microphone setup fails', async () => {
  const stop = vi.fn();
  const close = vi.fn().mockResolvedValue(undefined);
  vi.stubGlobal('navigator', {
    mediaDevices: { getUserMedia: async () => ({ getTracks: () => [{ stop }] }) },
  });
  vi.stubGlobal('AudioContext', class {
    close = close;
    async resume() { throw new Error('audio device unavailable'); }
  });

  await expect(openMic()).rejects.toThrow('audio device unavailable');
  expect(stop).toHaveBeenCalledTimes(1);
  expect(close).toHaveBeenCalledTimes(1);
});

it.each([[44100, 2048], [48000, 2048], [96000, 4096], [192000, 8192]])(
  'captures and locks a sustained C2 at %i Hz using %i samples',
  async (sampleRate, expectedSize) => {
    let timeMs = 0;
    const hz = 440 * 2 ** ((36 - 69) / 12);
    const analyser = {
      fftSize: 0,
      getFloatTimeDomainData(buf: Float32Array) {
        expect(buf.length).toBe(this.fftSize);
        for (let i = 0; i < buf.length; i++) {
          buf[i] = 0.15 * Math.sin(2 * Math.PI * hz * (timeMs / 1000 + i / sampleRate));
        }
      },
    };
    vi.stubGlobal('navigator', { mediaDevices: { getUserMedia: async () => ({ getTracks: () => [] }) } });
    vi.stubGlobal('AudioContext', class {
      sampleRate = sampleRate;
      async resume() {}
      async close() {}
      createMediaStreamSource() { return { connect() {} }; }
      createAnalyser() { return analyser; }
    });

    const mic = await openMic();
    expect(mic.fftSize).toBe(expectedSize);
    const buffer = new Float32Array(mic.fftSize);
    const detector = createPitchAnalyzer(mic.fftSize);
    const locker = createLocker({ id: 1, exercise: 'single', targetMidi: 36, refActualMidi: 36 }, false, 0);
    let lockedAt: number | null = null;
    for (; timeMs < 3000; timeMs += CONFIG.frameIntervalMs) {
      mic.read(buffer);
      const frame = detector.analyze(buffer, mic.sampleRate, timeMs);
      expect(frame.f0).toBeCloseTo(hz, 1);
      const result = locker.onFrame(frame);
      if (result) lockedAt = result.timeToLockMs;
    }
    expect(lockedAt).toBe(CONFIG.lockWindowMs);
    mic.stop();
  },
);
