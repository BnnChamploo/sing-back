// When scoring parameters change, increment paramsVersion and record the change in PARAMS_CHANGELOG.md.
export const CONFIG = {
  paramsVersion: 6,

  // Pitch detection
  fftSize: 2048,
  fftReferenceSampleRate: 48000,
  frameIntervalMs: 50,
  clarityMin: 0.9,      // Minimum clarity for accepting the selected pitch.
  // Pitchy selects the first peak that reaches this fraction of the strongest peak.
  // A higher cutoff rejects the half-period peak of a strong second harmonic (see pitch.test.ts).
  pitchPeakThreshold: 0.93,
  rmsMin: 0.005,        // RMS is relative to full scale.
  f0MinHz: 61,          // Allows C2 sung a semitone flat while rejecting the 50/60 Hz mains fundamentals.
  f0MaxHz: 1400,

  // Pitch lock
  lockWindowMs: 300,
  lockSpreadCents: 35,     // Allows mild vibrato while limiting early locks during a slide.
  lockMinFrames: 4,
  maxFrameGapMs: 150,
  dropoutToleranceMs: 100, // Zero makes any invalid frame interrupt a run.
  inTuneCents: 50,
  closeCents: 100,

  // Trial timing
  referenceMs: 1000,
  gapMs: 300,
  listenMs: 4000,       // Also used for the first note of a phrase.
  phraseListenMs: 2000, // Applies from the second note onward.
  phraseGapMs: 100,     // Gap between successive piano notes.
  phraseMaxNotes: 5,
  phraseReleaseCents: 50, // Silence or movement beyond this distance releases the previous phrase note.
  resultMs: 800,
  autoNextDelayMs: 600,

  defaultKeyboardLow: 48,  // C3
  defaultKeyboardHigh: 72, // C5
  // Display limits for keyboard panning.
  keyboardMinMidi: 36, // C2
  keyboardMaxMidi: 96, // C7
  rangePickLow: 36,  // C2
  rangePickHigh: 84, // C6
  rangeAutoMinSpan: 3, // Minimum span in semitones for automatic range capture only.

  traceMs: 6000,
  traceExportMs: 20000, // Retention window for the idle trace.
} as const;
