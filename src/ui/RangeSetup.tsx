import { useCallback, useEffect, useRef, useState } from 'react';
import { midiOf, noteName } from '../audio/pitch';
import { CONFIG } from '../config';
import { createRangeCapture, type CaptureReading } from '../exercise/rangeCapture';
import { isVocalNote, isVocalRange, parseRangeOption } from '../exercise/vocalRange';
import { useT, type Dict } from '../i18n';
import type { PitchFrame } from '../types';
import { updateRangeNotePreview, type RangeNotePreview } from './rangeNotePreview';
import { StudioIcon } from './StudioIcon';
import { StudioSelect } from './StudioSelect';
import './RangeSetup.css';

type Props = {
  frame: PitchFrame | null;
  initial?: { low: number; high: number } | null;
  onDone: (r: { low: number; high: number }) => void;
};

type Endpoint = 'low' | 'high';

function feedback(reading: CaptureReading, t: Dict): string {
  switch (reading.kind) {
    case 'waiting': return t.rangeWaiting;
    case 'quiet': return t.rangeQuiet;
    case 'unclear': return t.rangeUnclear;
    case 'lowClarity': return t.rangeLowClarity(CONFIG.clarityMin.toFixed(2));
    case 'outside': return t.rangeOutside;
    case 'unstable': return t.rangeUnstable;
    case 'interrupted': return t.rangeInterrupted;
    case 'higher': return t.rangeNeedHigher(noteName(reading.midi));
    case 'holding': return t.rangeHoldProgress(reading.elapsedMs, CONFIG.lockWindowMs);
    case 'captured': return '';
  }
}

const noteOption = (midi: number) => ({ value: String(midi), label: noteName(midi) });
const pickOptions = [{ value: '', label: '—' }];
for (let m = CONFIG.rangePickLow; m <= CONFIG.rangePickHigh; m++) pickOptions.push(noteOption(m));

function NoteSelect({ label, value, onChange }: { label: string; value: number | null; onChange: (midi: number | null) => void }) {
  const options = value != null && value > CONFIG.rangePickHigh ? [...pickOptions, noteOption(value)] : pickOptions;
  return <StudioSelect className="range-field" label={label} value={String(value ?? '')}
    options={options} onChange={(choice) => onChange(parseRangeOption(choice))} />;
}

export function RangeSetup({ frame, initial, onDone }: Props) {
  const t = useT();
  const [step, setStep] = useState<Endpoint | null>('low');
  const [low, setLow] = useState<number | null>(initial?.low ?? null);
  const [high, setHigh] = useState<number | null>(initial?.high ?? null);
  const [recorded, setRecorded] = useState({ low: false, high: false });
  const [reading, setReading] = useState<CaptureReading>({ kind: 'waiting' });
  const [preview, setPreview] = useState<RangeNotePreview | null>(null);
  const capture = useRef<ReturnType<typeof createRangeCapture> | null>(null);
  const previousFrame = useRef(frame);
  const minimumHigh = step === 'high' && low != null ? low + CONFIG.rangeAutoMinSpan : null;

  const listenFor = useCallback((next: Endpoint | null) => {
    capture.current = null;
    setReading({ kind: 'waiting' });
    setStep(next);
  }, []);

  const record = useCallback((endpoint: Endpoint, midi: number | null) => {
    if (endpoint === 'low') setLow(midi);
    else setHigh(midi);
    setRecorded((previous) => ({ ...previous, [endpoint]: midi != null }));
    if (midi == null) {
      listenFor(endpoint);
    } else if (endpoint === 'low') {
      const highAlreadySet = recorded.high && high != null && high > midi;
      listenFor(highAlreadySet ? null : 'high');
    } else {
      listenFor(low == null ? 'low' : midi > low ? null : 'high');
    }
  }, [high, low, recorded.high, listenFor]);

  useEffect(() => {
    if (!frame || frame === previousFrame.current) return;
    previousFrame.current = frame;
    setPreview((previous) => updateRangeNotePreview(previous, frame));
    if (!step) return;
    capture.current ??= createRangeCapture(minimumHigh);
    const result = capture.current(frame);
    if (result.kind === 'captured') record(step, result.midi);
    else setReading(result);
  }, [frame, step, minimumHigh, record]);

  const observedMidi = frame?.f0 != null ? Math.round(midiOf(frame.f0)) : null;
  const liveMidi = observedMidi == null ? null : preview?.midi ?? null;
  const canUseLive = isVocalNote(liveMidi) && observedMidi === liveMidi;
  const selection = { low, high };
  const valid = isVocalRange(selection);

  return (
    <section className="range-setup" aria-labelledby="range-title">
      <header className="range-heading">
        <h1 id="range-title">{t.rangeTitle}</h1>
        <p>{t.rangeAuto.trim()}</p>
      </header>
      <div className="range-listener">
        <div className="range-readout">
          <div className="range-readout-label">
            <StudioIcon name="mic" size={16} />
            {t.detectedNote}
          </div>
          <div className="range-readout-note" data-silent={liveMidi == null}>
            {liveMidi == null ? '—' : noteName(liveMidi)}
          </div>
          <div className="range-readout-foot">
            <span>{t.rangeClarity}</span>
            <span>{frame ? frame.clarity.toFixed(2) : '—'}</span>
          </div>
        </div>
        <div className="range-prompt">
          <div role="status" aria-live="polite">
            <h3>{step == null ? t.rangeCaptured : step === 'low' ? t.lowNote : t.highNote}</h3>
            {step ? <p className="range-instruction">{step === 'low' ? t.rangeLowPrompt : t.rangeHighPrompt}</p>
              : valid && <p className="range-instruction">{t.rangeBothSaved(noteName(selection.low), noteName(selection.high))}</p>}
            {step === 'high' && recorded.low && low != null && <p className="range-saved">{t.rangeLowSaved(noteName(low))}</p>}
            {step === 'low' && recorded.high && high != null && <p className="range-saved">{t.rangeHighSaved(noteName(high))}</p>}
          </div>
          {step && (
            <p className="range-feedback">
              {minimumHigh != null && !isVocalNote(minimumHigh) ? t.rangeNoAutoHigh : feedback(reading, t)}
            </p>
          )}
          <div className="range-actions">
            {step && <button type="button" className="range-action" onClick={() => { if (canUseLive) record(step, liveMidi); }} disabled={!canUseLive}>
              {step === 'low' ? t.useCurrentLow : t.useCurrentHigh}
            </button>}
            {step !== 'low' && <button type="button" className="range-action" onClick={() => listenFor('low')}>{step ? t.switchToLow : t.rangeRecaptureLow}</button>}
            {step !== 'high' && <button type="button" className="range-action" onClick={() => listenFor('high')}>{step ? t.switchToHigh : t.rangeRecaptureHigh}</button>}
          </div>
        </div>
      </div>
      <div className="range-footer">
        <div className="range-fields">
          <NoteSelect label={t.lowNote} value={low} onChange={(value) => record('low', value)} />
          <span className="range-field-divider" aria-hidden="true">–</span>
          <NoteSelect label={t.highNote} value={high} onChange={(value) => record('high', value)} />
        </div>
        <div className="range-finish">
          <button type="button" className="range-default" onClick={() => onDone({ low: CONFIG.defaultKeyboardLow, high: CONFIG.defaultKeyboardHigh })}>
            {t.skipDefault}
          </button>
          <button type="button" className="range-confirm" disabled={!valid} onClick={() => valid && onDone(selection)}>
            {t.confirm}
            <StudioIcon name="right" size={16} />
          </button>
        </div>
      </div>
      {low != null && high != null && high <= low && <p className="range-error" role="alert">{t.rangeInvalid}</p>}
    </section>
  );
}
