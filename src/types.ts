export type PitchFrame = {
  f0: number | null;  // Fundamental frequency in Hz, or null for an unusable frame.
  clarity: number;
  rms: number;        // Full scale is 1.
  timeMs: number;
  /** Unfiltered detector output for trace exports. Zero means no peak was found. */
  rawF0?: number;
};

/** Interval playback always includes the root. 'both' adds the target. */
export type Assist = 'both' | 'root';

export type NoLockReason = 'silent' | 'unstable' | 'interrupted' | 'tooShort';

export type Target = {
  id: number;
  exercise: 'single' | 'interval' | 'phrase';
  targetMidi: number;          // Pitch used for scoring.
  refMidi?: number;            // Interval root.
  refActualMidi: number;       // Key played as the reference. It can fall outside the singer's range.
  intervalSemitones?: number;
  phraseIndex?: number;
  phraseId?: string;           // Shared by every note in the phrase.
  assist?: Assist;
  attempt?: number;            // One-based attempt number.
};

export type LockResult = {
  targetId: number;
  cents: number;               // Judged deviation after applying ignoreOctave. Positive is sharp.
  rawSemitones: number;        // Signed deviation before octave folding.
  grade: 'inTune' | 'close' | 'off' | 'noLock';
  timeToLockMs: number | null;
  ignoreOctave: boolean;
  longestRunMs: number;
  noLockReason?: NoLockReason;
  minSpreadCents?: number;     // Smallest spread among unstable windows that met the duration and frame requirements.
};

export type Session = {
  sessionId: string; date: string;
  rangeLow: number; rangeHigh: number;
  results: Array<
    LockResult
    & Pick<Target, 'exercise' | 'targetMidi' | 'refMidi' | 'refActualMidi' | 'intervalSemitones' | 'phraseIndex' | 'assist' | 'attempt'>
    & { paramsVersion: number }
  >;
};
