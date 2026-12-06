import type { CSSProperties } from 'react';
import './PitchMeter.css';
import { midiOf, noteName } from '../audio/pitch';
import { CONFIG } from '../config';
import { useT } from '../i18n';
import type { LockerPeek } from '../judge/types';
import type { LockResult, PitchFrame } from '../types';
import { noLockText } from './reason';

type Props = {
  frame: PitchFrame | null;
  targetMidi: number | null;
  ignoreOctave: boolean;
  result: LockResult | null;
  debug?: boolean;
  peek?: LockerPeek | null;
};

const RANGE = 200; // Cents on either side of center.

/** Instantaneous pitch for the display. The locker grades the stable window. */
function liveCents(f0: number, target: number, ignoreOctave: boolean): number {
  let m = midiOf(f0);
  if (ignoreOctave) {
    const d = m - target;
    m = target + (((d + 6) % 12) + 12) % 12 - 6;
  }
  return (m - target) * 100;
}

export const GRADE_COLOR: Record<LockResult['grade'], string> = {
  inTune: '#374459', close: '#51495b', off: '#624653', noLock: '#484951',
};

const ticks = [-RANGE, -CONFIG.closeCents, -CONFIG.inTuneCents, 0, CONFIG.inTuneCents, CONFIG.closeCents, RANGE];
const position = (c: number) => `${50 + c / RANGE * 50}%`;
const thresholds = {
  '--tune-left': position(-CONFIG.inTuneCents), '--tune-right': position(CONFIG.inTuneCents),
  '--close-left': position(-CONFIG.closeCents), '--close-right': position(CONFIG.closeCents),
} as CSSProperties;

export function PitchMeter({ frame, targetMidi, ignoreOctave, result, debug, peek }: Props) {
  const t = useT();
  const f0 = frame?.f0 ?? null;
  const cents = f0 != null && targetMidi != null ? liveCents(f0, targetMidi, ignoreOctave) : null;
  const shown = result ? result.cents : cents;
  const pos = Number.isFinite(shown as number) ? Math.max(-RANGE, Math.min(RANGE, shown as number)) : null;
  const reason = result ? noLockText(result, t) : null;

  return (
    <section className="pitch-meter" aria-label={t.pitchMeter.title}>
      <div className="pitch-meter__head">
        <h2>{t.pitchMeter.title} <span className="pitch-meter__units">{t.pitchMeter.units}</span></h2>
        <div className="pitch-meter__reading">
          <strong className="pitch-meter__note">{f0 != null ? noteName(midiOf(f0)) : '—'}</strong>
          {shown != null && Number.isFinite(shown)
            ? <span>{t.centsLabel(Math.abs(Math.round(shown)))} {shown > 0 ? t.sharp : shown < 0 ? t.flat : ''}</span>
            : targetMidi != null && <span>…</span>}
        </div>
      </div>
      <div className="pitch-meter__scale" style={thresholds}>
        <div className="pitch-meter__track">
          <div className="pitch-meter__zero" />
          {pos != null && <div className="pitch-meter__indicator" style={{ left: position(pos) }} />}
        </div>
        <div className="pitch-meter__axis" aria-hidden="true">
          {ticks.map((tick) => (
            <span className="pitch-meter__tick" key={tick} style={{ left: position(tick) }}>
              {tick < 0 ? '−' : tick > 0 ? '+' : ''}{Math.abs(tick)}
            </span>
          ))}
        </div>
      </div>
      <div className="pitch-meter__details">
        {result && (
          <div className="pitch-meter__result" style={{ color: GRADE_COLOR[result.grade] }}>
            <strong>{t.grade[result.grade]}</strong>
            {reason && ` — ${reason}`}
            {result.timeToLockMs != null && ` · ${Math.round(result.timeToLockMs)} ms`}
            {Number.isFinite(result.rawSemitones) && Math.abs(result.rawSemitones) >= 6 && ` · ${t.octaveError}`}
          </div>
        )}
        <div className="pitch-meter__signal">
          <span>{t.pitchMeter.frequency} <b>{f0 != null ? f0.toFixed(1) + ' Hz' : '—'}</b></span>
          <span>{t.pitchMeter.clarity} <b>{frame ? frame.clarity.toFixed(2) : '—'}</b></span>
        </div>
      </div>
      {debug && (
        <div className="pitch-meter__debug">
          debug · rms {frame ? frame.rms.toFixed(4) : '—'}/{CONFIG.rmsMin}
          {peek && (
            <>
              {' · '}run {Math.round(peek.runMs)}/{CONFIG.lockWindowMs} ms
              {' · '}spread {peek.spreadCents.toFixed(1)}/{CONFIG.lockSpreadCents} cent
              {' · '}frames {peek.frames}/{CONFIG.lockMinFrames}
            </>
          )}
        </div>
      )}
    </section>
  );
}
