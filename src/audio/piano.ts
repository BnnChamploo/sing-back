import * as Tone from 'tone';

// Tone.Sampler transposes the nearest Salamander sample for unlisted keys.
const URLS: Record<string, string> = {
  C3: 'C3.mp3', 'D#3': 'Ds3.mp3', 'F#3': 'Fs3.mp3', A3: 'A3.mp3',
  C4: 'C4.mp3', 'D#4': 'Ds4.mp3', 'F#4': 'Fs4.mp3', A4: 'A4.mp3',
  C5: 'C5.mp3', 'D#5': 'Ds5.mp3',
};

let sampler: Tone.Sampler | null = null;
let loading: Promise<void> | null = null;

export function load(): Promise<void> {
  if (loading) return loading;
  loading = new Promise<void>((resolve, reject) => {
    sampler = new Tone.Sampler({
      urls: URLS,
      baseUrl: 'https://tonejs.github.io/audio/salamander/',
      release: 1,
      onload: () => resolve(),
      onerror: (e) => reject(e),
    }).toDestination();
  }).catch((error) => {
    sampler?.dispose();
    sampler = null;
    loading = null;
    throw error;
  });
  return loading;
}

/** Call from a user gesture to resume the audio context. */
export async function unlock(): Promise<void> {
  await Tone.start();
}

export const isLoaded = () => sampler?.loaded ?? false;

export function press(midi: number, durMs: number): void {
  if (!sampler?.loaded) return;
  sampler.triggerAttackRelease(Tone.Frequency(midi, 'midi').toFrequency(), durMs / 1000);
}
