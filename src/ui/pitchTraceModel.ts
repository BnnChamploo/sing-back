import type { CaptureFormat } from '../audio/mic';
import { midiOf, noteName } from '../audio/pitch';
import { CONFIG } from '../config';
import type { FlowState, Phase } from '../exercise/flow';
import type { LockResult, PitchFrame, Target } from '../types';

export type TracePoint = {
  t: number;
  m: number | null;
  f0: number | null;
  rawF0: number | null;
  clarity: number;
  rms: number;
  target: number | null;
  phase: Phase;
  noteIndex: number | null;
};

export type NoteSpan = {
  noteIndex: number;
  targetMidi: number;
  startMs: number; // Session time when the locker began listening for this note.
  endMs: number;
  lockMs: number | null;
  result: LockResult | null;
};

export type TraceMetaBase = Record<string, unknown> | null;

const MAX_TRIAL_FRAMES = 1200;

const finiteOrNull = (x: number | null | undefined): number | null =>
  x == null || !Number.isFinite(x) ? null : x;

/** Trace exports retain raw measurements so rounding cannot hide a threshold rejection. */
export function createTraceRecorder(capture: CaptureFormat | null = null) {
  let idleHist: TracePoint[] = [];
  let trialHist: TracePoint[] = [];
  let spans: NoteSpan[] = [];
  let prevPhase: Phase = 'idle';
  let lastFrameTime: number | null = null;
  let trialFirstId: number | null = null;
  let frozenMeta: TraceMetaBase = null;

  function clearTrial() {
    trialHist = [];
    spans = [];
    trialFirstId = null;
    frozenMeta = null;
  }

  function update(frame: PitchFrame | null, flow: FlowState, getMeta?: () => TraceMetaBase) {
    if (flow.targets.length === 0 && flow.phase === 'idle') {
      if (trialHist.length > 0 || spans.length > 0 || trialFirstId != null) {
        clearTrial();
      }
    }

    // Freeze the settings for this trial or retry before the user can change them.
    const firstId = flow.targets[0]?.id ?? null;
    if (firstId != null && (firstId !== trialFirstId || (flow.phase === 'reference' && prevPhase === 'idle'))) {
      trialHist = [];
      spans = [];
      idleHist = [];
      trialFirstId = firstId;
      frozenMeta = getMeta ? getMeta() : null;
    }

    // Flow transitions also run when no microphone frame arrives.
    for (let i = 0; i < flow.listenStartMs.length; i++) {
      const startMs = flow.listenStartMs[i];
      const span = spans[i] ??= {
        noteIndex: i, targetMidi: flow.targets[i].targetMidi, startMs, endMs: startMs, lockMs: null, result: null,
      };
      span.result = flow.results[i] ?? null;
      span.endMs = flow.listenEndMs[i] ?? span.endMs;
      span.lockMs = span.result?.timeToLockMs != null ? span.endMs : null;
    }

    if (frame && !flow.targets.length && lastFrameTime != null && frame.timeMs < lastFrameTime) {
      idleHist = [];
      lastFrameTime = null;
    }
    if (frame && (lastFrameTime == null || frame.timeMs > lastFrameTime)) {
      lastFrameTime = frame.timeMs;

      // React may deliver a frame alongside a later flow state. Its timestamp determines which note heard it.
      const span = spans.find((s) => frame.timeMs >= s.startMs && frame.timeMs <= (flow.listenEndMs[s.noteIndex] ?? Infinity));
      const beforeListening = flow.phase === 'reference' || flow.phase === 'gap'
        || (flow.phase === 'listening' && frame.timeMs < flow.listenStartMs[0]);
      if (span || beforeListening) {
        if (trialHist.length < MAX_TRIAL_FRAMES) {
          trialHist.push({
            t: frame.timeMs,
            m: frame.f0 != null ? midiOf(frame.f0) : null,
            f0: frame.f0,
            rawF0: frame.rawF0 ?? null,
            clarity: frame.clarity,
            rms: frame.rms,
            target: span?.targetMidi ?? null,
            phase: span ? 'listening' : flow.phase === 'reference' ? 'reference' : 'gap',
            noteIndex: span?.noteIndex ?? null,
          });
        }

        if (span && flow.listenEndMs[span.noteIndex] == null) span.endMs = frame.timeMs;
      } else if (flow.targets.length === 0) {
        idleHist.push({
          t: frame.timeMs,
          m: frame.f0 != null ? midiOf(frame.f0) : null,
          f0: frame.f0,
          rawF0: frame.rawF0 ?? null,
          clarity: frame.clarity,
          rms: frame.rms,
          target: null,
          phase: 'idle',
          noteIndex: null,
        });
        while (idleHist.length && idleHist[0].t < frame.timeMs - CONFIG.traceExportMs) {
          idleHist.shift();
        }
      }
    }

    prevPhase = flow.phase;

    const hasTrial = flow.targets.length > 0 && (trialHist.length > 0 || spans.length > 0);
    const isFrozen = hasTrial && (flow.phase === 'result' || flow.phase === 'answer' || flow.phase === 'idle');
    return {
      hasTrial,
      isFrozen,
      trialHist,
      idleHist,
      spans,
    };
  }

  function buildExportDoc(flow: FlowState, getLiveMeta?: () => TraceMetaBase, exportedAt = new Date().toISOString()) {
    const hasTrial = flow.targets.length > 0 && (trialHist.length > 0 || spans.length > 0);
    const isFrozen = hasTrial && (flow.phase === 'result' || flow.phase === 'answer' || flow.phase === 'idle');
    const exportSource = hasTrial ? trialHist : idleHist;

    let meta: Record<string, unknown> | null = null;
    if (hasTrial) {
      const base = frozenMeta ?? (getLiveMeta ? getLiveMeta() : null);
      meta = base
        ? {
            ...base,
            currentTargets: flow.targets as Target[],
            currentResults: flow.results as LockResult[],
          }
        : {
            currentTargets: flow.targets as Target[],
            currentResults: flow.results as LockResult[],
          };
    } else {
      meta = getLiveMeta ? getLiveMeta() : null;
    }

    return {
      kind: 'singback-pitch-trace',
      exportedAt,
      paramsVersion: CONFIG.paramsVersion,
      mode: hasTrial ? (isFrozen ? 'frozen-trial' : 'active-trial') : 'rolling-idle',
      note: 'timeMs = session clock (performance.now() - t0). f0Hz is null when the frame was rejected by the guards '
        + '(clarity / rms / f0 range). rawF0Hz is the pitch estimate from the original input (0 = no peak found). '
        + 'rms describes the original input. On a successful low-pass retry, f0Hz and clarity describe the filtered estimate.',
      config: {
        fftSize: capture?.fftSize ?? CONFIG.fftSize, sampleRate: capture?.sampleRate ?? null,
        frameIntervalMs: CONFIG.frameIntervalMs,
        clarityMin: CONFIG.clarityMin, pitchPeakThreshold: CONFIG.pitchPeakThreshold, rmsMin: CONFIG.rmsMin,
        f0MinHz: CONFIG.f0MinHz, f0MaxHz: CONFIG.f0MaxHz,
        lockWindowMs: CONFIG.lockWindowMs, lockSpreadCents: CONFIG.lockSpreadCents, lockMinFrames: CONFIG.lockMinFrames,
        maxFrameGapMs: CONFIG.maxFrameGapMs, dropoutToleranceMs: CONFIG.dropoutToleranceMs,
        inTuneCents: CONFIG.inTuneCents, closeCents: CONFIG.closeCents,
      },
      meta,
      spans: spans.map((s) => ({
        noteIndex: s.noteIndex,
        targetMidi: s.targetMidi,
        targetNote: noteName(s.targetMidi),
        startMs: finiteOrNull(s.startMs),
        endMs: finiteOrNull(s.endMs),
        lockMs: finiteOrNull(s.lockMs),
      })),
      frames: exportSource.map((p) => ({
        timeMs: finiteOrNull(p.t),
        phase: p.phase,
        noteIndex: p.noteIndex,
        targetMidi: p.target,
        f0Hz: finiteOrNull(p.f0),
        midi: finiteOrNull(p.m),
        rawF0Hz: finiteOrNull(p.rawF0),
        clarity: finiteOrNull(p.clarity),
        rms: finiteOrNull(p.rms),
      })),
    };
  }

  return { update, buildExportDoc };
}
