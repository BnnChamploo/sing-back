import type { CSSProperties } from 'react';
import { noteName } from '../audio/pitch';
import { pianoKey } from './pianoGeometry';
import './Keyboard.css';

type Props = {
  low: number;
  high: number;
  pressed: Set<number>;
  labels?: Map<number, string>;
  range?: { low: number; high: number } | null;
  cue?: number | null;
  onPress?: (midi: number) => void;
  onShift: (direction: -1 | 1) => void;
  canShiftLeft: boolean;
  canShiftRight: boolean;
  shiftLeftLabel: string;
  shiftRightLabel: string;
};

// Two octaves on each side cover the spill into the margins of wide displays.
const WING_NOTES = 24;

export function Keyboard({
  low, high, pressed, labels, range, cue, onPress, onShift,
  canShiftLeft, canShiftRight, shiftLeftLabel, shiftRightLabel,
}: Props) {
  const origin = pianoKey(low).left;
  const last = pianoKey(high);
  const span = last.left + last.width - origin;
  const keys = Array.from({ length: high - low + 1 }, (_, index) => pianoKey(low + index));

  function placement(key: ReturnType<typeof pianoKey>, offset = 0): CSSProperties {
    return { left: `${(key.left - origin) / span * 100 + offset}%`, width: `${key.width / span * 100}%` };
  }

  function wing(direction: -1 | 1) {
    const left = direction === -1;
    const edge = left ? low : high;
    const description = left ? shiftLeftLabel : shiftRightLabel;
    return (
      <button type="button" className={`kb-wing ${left ? 'kb-wing--left' : 'kb-wing--right'}`}
        disabled={!(left ? canShiftLeft : canShiftRight)}
        aria-label={description} title={description} onClick={() => onShift(direction)}>
        {Array.from({ length: WING_NOTES }, (_, index) => {
          const key = pianoKey(edge + direction * (index + 1));
          return <span key={key.midi} aria-hidden="true" data-nearest={index === 0 || undefined}
            className={`kb-wing-key ${key.black ? 'black' : 'white'}`}
            style={{ ...placement(key, left ? 100 : -100), filter: `blur(${Math.min(2.5, .2 + index * .19)}px)` }} />;
        })}
      </button>
    );
  }

  return (
    <div className="kb-case">
      <div className="kb">
        {wing(-1)}
        {keys.map((key) => {
          const { midi, black } = key;
          const name = noteName(midi);
          const shortcut = labels?.get(midi);
          const classes = ['kb-key', black ? 'black' : 'white'];
          if (midi % 12 === 0) classes.push('kb-octave');
          if (range && (midi < range.low || midi > range.high)) classes.push('out');
          if (cue === midi) classes.push('cue');
          if (pressed.has(midi)) classes.push('down');
          return (
            <button key={midi} type="button" className={classes.join(' ')} style={placement(key)}
              aria-label={name} aria-keyshortcuts={shortcut} onPointerDown={() => onPress?.(midi)}
              onClick={(event) => { if (event.detail === 0) onPress?.(midi); }}>
              <span className="kb-label" aria-hidden="true">
                <span className="kb-note">
                  {black ? <>{name.slice(0, 2)}<span className="kb-register">{name.slice(2)}</span></> : name}
                </span>
                {shortcut && <kbd className="kb-shortcut">{shortcut}</kbd>}
              </span>
            </button>
          );
        })}
        {wing(1)}
      </div>
    </div>
  );
}
