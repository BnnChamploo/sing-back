import { useCallback, useEffect, useReducer, useRef } from 'react';
import { midiOf } from '../audio/pitch';
import { CONFIG } from '../config';
import { createLocker } from '../judge/lock';
import type { Locker } from '../judge/types';
import type { LockResult, PitchFrame, Target } from '../types';

export type Phase = 'idle' | 'reference' | 'gap' | 'listening' | 'result' | 'answer';

export type FlowState = {
  phase: Phase;
  targets: Target[];
  results: LockResult[];    // Appended in target order.
  noteIndex: number;
  listenStartMs: number[];  // Per-note start times shared with the locker.
  listenEndMs: number[];    // Frame time on lock, session clock on timeout or stop.
};

type Action =
  | { type: 'start'; targets: Target[] }
  | { type: 'phase'; phase: 'gap' | 'answer' }
  | { type: 'listen'; noteIndex: number; startMs: number }
  | { type: 'noteResult'; result: LockResult; endMs: number }
  | { type: 'allDone' }
  | { type: 'reset'; endMs?: number }
  | { type: 'clear' };

const EMPTY: FlowState = { phase: 'idle', targets: [], results: [], noteIndex: 0, listenStartMs: [], listenEndMs: [] };

function reducer(s: FlowState, a: Action): FlowState {
  switch (a.type) {
    case 'start': return { ...EMPTY, phase: 'reference', targets: a.targets };
    case 'phase': return { ...s, phase: a.phase };
    case 'listen': {
      const listenStartMs = [...s.listenStartMs];
      listenStartMs[a.noteIndex] = a.startMs;
      return { ...s, phase: 'listening', noteIndex: a.noteIndex, listenStartMs };
    }
    case 'noteResult': return { ...s, results: [...s.results, a.result], listenEndMs: [...s.listenEndMs, a.endMs] };
    case 'allDone': return { ...s, phase: 'result' };
    case 'reset': return {
      ...s, phase: 'idle',
      listenEndMs: s.phase === 'listening' && a.endMs != null ? [...s.listenEndMs, a.endMs] : s.listenEndMs,
    };
    case 'clear': return EMPTY;
  }
}

type Opts = {
  pressKey: (midi: number, durMs: number) => void;
  now: () => number;
  ignoreOctave: boolean;
  /** Emit each score as soon as its listening window ends. */
  onResult: (target: Target, result: LockResult) => void;
  /** Called after answer playback when the next trial can start. */
  onDone: (targets: Target[]) => void;
};

export function useExerciseFlow(opts: Opts) {
  const [state, dispatch] = useReducer(reducer, EMPTY);
  const optsRef = useRef(opts);
  optsRef.current = opts;
  const locker = useRef<Locker | null>(null);
  const targetsRef = useRef<Target[]>([]);
  const noteRef = useRef(0);
  const trialIgnoreOctaveRef = useRef(false);
  // Hold the previous sung pitch until release so a sustained note cannot lock twice.
  const holdMidi = useRef<number | null>(null);
  const timers = useRef<number[]>([]);

  const clearTimers = () => { timers.current.forEach(clearTimeout); timers.current = []; };
  const after = (ms: number, fn: () => void) => { timers.current.push(window.setTimeout(fn, ms)); };

  const playSeq = (midis: number[]) => {
    const step = CONFIG.referenceMs + CONFIG.phraseGapMs;
    midis.forEach((m, i) => after(i * step, () => optsRef.current.pressKey(m, CONFIG.referenceMs)));
    return midis.length * CONFIG.referenceMs + (midis.length - 1) * CONFIG.phraseGapMs;
  };

  const finishAll = () => {
    const targets = targetsRef.current;
    dispatch({ type: 'allDone' });
    after(CONFIG.resultMs, () => {
      dispatch({ type: 'phase', phase: 'answer' });
      const dur = playSeq(targets.map((t) => t.targetMidi));
      after(dur, () => {
        dispatch({ type: 'reset' });
        optsRef.current.onDone(targets);
      });
    });
  };

  const listenNote = (i: number) => {
    const t = targetsRef.current[i];
    noteRef.current = i;
    const startMs = optsRef.current.now();
    locker.current = createLocker(t, trialIgnoreOctaveRef.current, startMs);
    dispatch({ type: 'listen', noteIndex: i, startMs });
    // Allow more time to start singing after hearing a whole phrase.
    const win = t.exercise === 'phrase' && i > 0 ? CONFIG.phraseListenMs : CONFIG.listenMs;
    after(win, () => { if (locker.current) noteDone(locker.current.timeout(), optsRef.current.now()); });
  };

  const noteDone = (r: LockResult, endMs: number) => {
    locker.current = null;
    clearTimers();
    const target = targetsRef.current[noteRef.current];
    dispatch({ type: 'noteResult', result: r, endMs });
    optsRef.current.onResult(target, r);
    // Release tracks the actual sung octave even when grading ignores it.
    holdMidi.current = r.grade !== 'noLock' ? target.targetMidi + r.rawSemitones : null;
    const next = noteRef.current + 1;
    if (next < targetsRef.current.length) listenNote(next);
    else finishAll();
  };

  const start = useCallback((targets: Target[]) => {
    if (!targets.length) return;
    clearTimers();
    locker.current = null;
    holdMidi.current = null;
    targetsRef.current = targets;
    trialIgnoreOctaveRef.current = optsRef.current.ignoreOctave;
    dispatch({ type: 'start', targets });
    const refKeys = targets.flatMap((t) =>
      t.exercise === 'interval' && t.assist === 'both' ? [t.refActualMidi, t.targetMidi] : [t.refActualMidi]);
    const dur = playSeq(refKeys);
    after(dur, () => {
      dispatch({ type: 'phase', phase: 'gap' });
      after(CONFIG.gapMs, () => listenNote(0));
    });
  }, []);

  const onFrame = useCallback((frame: PitchFrame) => {
    const l = locker.current;
    if (!l) return;
    const hold = holdMidi.current;
    if (hold != null) {
      const still = frame.f0 != null && Math.abs(midiOf(frame.f0) - hold) * 100 <= CONFIG.phraseReleaseCents;
      if (still) return;
      holdMidi.current = null;
    }
    const r = l.onFrame(frame);
    if (r) noteDone(r, frame.timeMs);
  }, []);

  const cancel = useCallback(() => {
    clearTimers();
    locker.current = null;
    dispatch({ type: 'reset', endMs: optsRef.current.now() });
  }, []);

  const clear = useCallback(() => {
    clearTimers();
    locker.current = null;
    dispatch({ type: 'clear' });
  }, []);

  useEffect(() => clearTimers, []);

  const complete = state.targets.length > 0 && state.results.length === state.targets.length;
  return {
    state,
    target: state.targets[Math.min(state.noteIndex, state.targets.length - 1)] ?? null,
    result: complete ? state.results[state.results.length - 1] : null,
    start,
    onFrame,
    cancel,
    clear,
    peek: () => locker.current?.peek?.() ?? null,
    busy: state.phase !== 'idle',
  };
}
