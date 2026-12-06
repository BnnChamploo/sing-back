import { CONFIG } from '../config';

export type CaptureFormat = {
  sampleRate: number;
  fftSize: number;
};

export type Mic = CaptureFormat & {
  ctx: AudioContext;
  /** Supply a buffer of fftSize samples. */
  read(buf: Float32Array): void;
  stop(): void;
};

export async function openMic(): Promise<Mic> {
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
    video: false,
  });
  let ctx: AudioContext | undefined;
  const stop = () => {
    stream.getTracks().forEach((track) => track.stop());
    if (ctx && ctx.state !== 'closed') void ctx.close().catch(() => {});
  };
  try {
    ctx = new AudioContext();
    await ctx.resume();
    const source = ctx.createMediaStreamSource(stream);
    const analyser = ctx.createAnalyser();
    // Preserve enough periods of a low note when the audio context runs above 48 kHz.
    const rateScale = Math.max(1, ctx.sampleRate / CONFIG.fftReferenceSampleRate);
    analyser.fftSize = Math.min(32768, CONFIG.fftSize * 2 ** Math.ceil(Math.log2(rateScale)));
    source.connect(analyser);
    return {
      ctx, sampleRate: ctx.sampleRate, fftSize: analyser.fftSize,
      read: (buf) => analyser.getFloatTimeDomainData(buf), stop,
    };
  } catch (error) {
    stop();
    throw error;
  }
}
