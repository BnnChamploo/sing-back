import { noteName } from '../audio/pitch';
import { CONFIG } from '../config';
import type { FlowState } from '../exercise/flow';
import { shiftIntoRange, type Range } from '../exercise/generator';
import { intervalLabel, type IntervalDirection, type IntervalSet } from '../exercise/intervals';
import { phraseStepHint } from '../exercise/phraseHint';
import { useT, type Dict } from '../i18n';
import type { Assist, LockResult, Target } from '../types';
import { noLockText } from './reason';
import { StudioSelect } from './StudioSelect';
import './PracticeControls.css';

export type ExerciseKind = 'single' | 'interval' | 'phrase';

type Props = {
  exercise: ExerciseKind;
  setExercise: (e: ExerciseKind) => void;
  auto: boolean;
  setAuto: (v: boolean) => void;
  ignoreOctave: boolean;
  setIgnoreOctave: (v: boolean) => void;
  assist: Assist;
  setAssist: (a: Assist) => void;
  intervalSet: IntervalSet;
  setIntervalSet: (s: IntervalSet) => void;
  intervalDir: IntervalDirection;
  setIntervalDir: (d: IntervalDirection) => void;
  tooNarrow: boolean;
  flow: FlowState;
  range: Range;
  onNext: () => void;
  onRetry: (() => void) | null;
  onStop: () => void;
  phraseNotes: number[];
  onPhraseClear: () => void;
  onPhraseSing: () => void;
};

const modeKeys: ExerciseKind[] = ['single', 'interval', 'phrase'];

function rangeHint(key: number, target: number, r: Range, t: Dict): string | null {
  if (key === target) return null;
  return key > r.high ? t.aboveRange(noteName(key), noteName(target)) : t.belowRange(noteName(key), noteName(target));
}

function TransportIcon({ kind }: { kind: 'play' | 'stop' | 'retry' }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      {kind === 'play' && <path fill="currentColor" d="M6.5 4.7c0-.9.96-1.45 1.73-1L20.7 11a1.16 1.16 0 0 1 0 2L8.23 20.3a1.15 1.15 0 0 1-1.73-1z" />}
      {kind === 'stop' && <rect x="5" y="5" width="14" height="14" rx="2" fill="currentColor" />}
      {kind === 'retry' && <path d="M4 10a8 8 0 1 1 .7 6M4 4v6h6" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" />}
    </svg>
  );
}

export function ExerciseBar(p: Props) {
  const t = useT();
  const { phase, targets, results, noteIndex } = p.flow;
  const busy = phase !== 'idle';
  const cur: Target | undefined = targets[Math.min(noteIndex, targets.length - 1)];
  const isPhrase = cur?.exercise === 'phrase';
  const complete = targets.length > 0 && results.length === targets.length;
  const beforeResult = busy && phase !== 'result' && phase !== 'answer';
  const curHint = cur ? rangeHint(cur.refActualMidi, cur.targetMidi, p.range, t) : null;
  const modeNames = { single: t.exSingle, interval: t.exInterval, phrase: t.exPhrase };
  const phrase = p.exercise === 'phrase';
  const nextLabel = phrase ? t.phraseSing : t.nextLabel;
  const idleHint = { single: t.hintSingle, interval: t.hintIntervalIdle, phrase: t.hintPhrase }[p.exercise];

  return (
    <section className="exercise-console" aria-label={t.exercise}>
      <div className="exercise-console__top">
        <div className="exercise-modes" role="group" aria-label={t.exercise}>
          {modeKeys.map((mode) => (
            <button type="button" key={mode} aria-pressed={p.exercise === mode} disabled={busy}
              onClick={(e) => { if (mode !== p.exercise) p.setExercise(mode); e.currentTarget.blur(); }}>
              {modeNames[mode]}
            </button>
          ))}
        </div>
        <div className="exercise-options">
          {!phrase && <label className="exercise-switch">
            <input type="checkbox" checked={p.auto}
              onChange={(e) => { p.setAuto(e.target.checked); e.target.blur(); }} />
            <span>{t.autoNext}</span>
          </label>}
          <label className="exercise-switch" title={t.ignoreOctave}>
            <input type="checkbox" checked={p.ignoreOctave} disabled={busy}
              onChange={(e) => { p.setIgnoreOctave(e.target.checked); e.target.blur(); }} />
            <span>{t.ignoreOctaveLabel}</span>
          </label>
        </div>
      </div>

      {p.exercise === 'interval' && (
        <div className="exercise-interval">
          <StudioSelect label={t.assistLabel} value={p.assist} disabled={busy} onChange={p.setAssist}
            options={[{ value: 'both', label: t.assistNames.both }, { value: 'root', label: t.assistNames.root }]} />
          <StudioSelect label={t.setLabel} value={p.intervalSet} disabled={busy} onChange={p.setIntervalSet}
            options={[{ value: 'scale', label: t.setNames.scale }, { value: 'all', label: t.setNames.all }]} />
          <StudioSelect label={t.dirLabel} value={p.intervalDir} disabled={busy} onChange={p.setIntervalDir}
            options={[{ value: 'asc', label: t.dirNames.asc }, { value: 'desc', label: t.dirNames.desc }, { value: 'both', label: t.dirNames.both }]} />
        </div>
      )}

      <div className="exercise-transport">
        <div className="exercise-instruction">
          <strong className="exercise-phase" data-phase={phase} role="status">
            {phase === 'idle' ? t.readyToPlay : t.phase[phase]}
            {phase === 'listening' && isPhrase && <small>{t.phraseNote(noteIndex + 1, targets.length)}</small>}
          </strong>
          {!busy && !complete && <p>{idleHint}</p>}
          {cur && !isPhrase && (busy || complete) && <p className="exercise-note-line">
            {cur.exercise === 'interval' ? <span>
              {t.root} <b>{noteName(cur.refActualMidi)}</b> → {t.sing} <b>{cur.intervalSemitones! < 0 ? '↓' : '↑'} {intervalLabel(cur.intervalSemitones!, t)}</b>
            </span> : <span>
              {t.reference} <b>{noteName(cur.refActualMidi)}</b>
              {curHint && <span className="exercise-hint"> · {curHint}</span>}
            </span>}
            {complete && <span>
              {t.targetNote} <b>{noteName(cur.targetMidi)}</b>
              {(cur.attempt ?? 1) > 1 && <small> · #{cur.attempt}</small>}
            </span>}
          </p>}
          {isPhrase && beforeResult && <div className="exercise-phrase-cue">
            {phase === 'listening' && <strong>{t.singCue} {noteName(cur.targetMidi)}</strong>}
            <div className="exercise-phrase-sequence">
              {targets.map((x, i) => <span key={x.id} aria-current={phase === 'listening' && i === noteIndex ? 'step' : undefined}>{noteName(x.targetMidi)}</span>)}
            </div>
            <RangeHints keys={targets.map((x) => x.refActualMidi)} range={p.range} targets={targets} />
          </div>}
        </div>
        <div className="exercise-actions">
          {p.onRetry && <button type="button" className="exercise-minor" onClick={p.onRetry} title={t.retry} aria-label={t.retry}>
            <TransportIcon kind="retry" /><span>{t.retryLabel}</span>
          </button>}
          {!busy && p.auto && <button type="button" className="exercise-minor" onClick={p.onStop}><TransportIcon kind="stop" /> {t.stop}</button>}
          <button type="button" className="exercise-primary" onClick={busy ? p.onStop : phrase ? p.onPhraseSing : p.onNext}
            disabled={!busy && phrase && !p.phraseNotes.length} title={busy ? t.stop : phrase ? t.phraseSing : t.next}>
            <span className="exercise-primary__disc"><TransportIcon kind={busy ? 'stop' : 'play'} /></span>
            <span>{busy ? t.stop : nextLabel}</span>
            {!busy && !phrase && <kbd aria-hidden="true">{t.spaceKey}</kbd>}
          </button>
        </div>
      </div>

      {p.tooNarrow && p.exercise === 'interval' && <p className="exercise-hint" role="status">{t.rangeTooNarrow}</p>}
      {phrase && !busy && <div className="exercise-phrase-editor">
        <span>{t.phraseSelected}</span>
        <strong>{p.phraseNotes.map(noteName).join(' · ') || '—'}</strong>
        <small>{p.phraseNotes.length}/{CONFIG.phraseMaxNotes}</small>
        <button type="button" className="exercise-minor" onClick={p.onPhraseClear} disabled={!p.phraseNotes.length}>{t.phraseClear}</button>
        <RangeHints keys={p.phraseNotes} range={p.range} />
      </div>}
      {isPhrase && complete && <PhraseResult targets={targets} results={results} />}
    </section>
  );
}

function RangeHints({ keys, range, targets }: { keys: number[]; range: Range; targets?: Target[] }) {
  const t = useT();
  const hints = keys
    .map((k, i) => rangeHint(k, targets ? targets[i].targetMidi : shiftIntoRange(k, range), range, t))
    .filter((h, i, all): h is string => h != null && all.indexOf(h) === i);
  return hints.length ? <p className="exercise-hint">{hints.join(' · ')}</p> : null;
}

function PhraseResult({ targets, results }: { targets: FlowState['targets']; results: LockResult[] }) {
  const t = useT();
  const abs = results.filter((r) => r.grade !== 'noLock' && Number.isFinite(r.cents)).map((r) => Math.abs(r.cents));
  const mean = abs.length ? (abs.reduce((a, b) => a + b, 0) / abs.length).toFixed(0) : '—';
  return (
    <div className="exercise-phrase-result">
      {targets.map((x, i) => {
        const r = results[i];
        const reason = noLockText(r, t);
        const step = phraseStepHint(targets, results, i);
        return (
          <div key={x.id} data-grade={r.grade}>
            <b>{noteName(x.targetMidi)}</b> {t.grade[r.grade]}
            {Number.isFinite(r.cents) && <span> {r.cents > 0 ? '+' : ''}{t.centsLabel(Math.round(r.cents))}</span>}
            {reason && <span> — {reason}</span>}
            {step && <span className="exercise-hint"> · {t.stepHint(step)}</span>}
          </div>
        );
      })}
      <small>{t.phraseMeanAbs(mean)}</small>
    </div>
  );
}
