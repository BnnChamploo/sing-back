import { useEffect, useRef, useState } from 'react';
import { CONFIG } from '../config';
import type { PitchFrame } from '../types';
import type { Mic } from './mic';
import { createPitchAnalyzer } from './pitch';

export function usePitch(mic: Mic | null, now: () => number, onFrame?: (f: PitchFrame) => void) {
  const [frame, setFrame] = useState<PitchFrame | null>(null);
  const cb = useRef(onFrame);
  cb.current = onFrame;

  useEffect(() => {
    if (!mic) return;
    const analyzer = createPitchAnalyzer(mic.fftSize);
    const buf = new Float32Array(mic.fftSize);
    const id = setInterval(() => {
      mic.read(buf);
      const f = analyzer.analyze(buf, mic.sampleRate, now());
      setFrame(f);
      cb.current?.(f);
    }, CONFIG.frameIntervalMs);
    return () => clearInterval(id);
  }, [mic, now]);

  return { frame, clearFrame: () => setFrame(null) };
}
