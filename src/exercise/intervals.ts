import type { Dict } from '../i18n';

export type IntervalKey = keyof Dict['intervals'];
export type SolfegeKey = keyof Dict['solfege'];
/** The scale set covers movable-do major-scale intervals. The full set adds minor seconds and thirds. */
export type IntervalSet = 'scale' | 'all';
export type IntervalDirection = 'asc' | 'desc' | 'both';
export type Interval = { key: IntervalKey; semitones: number; solfege?: SolfegeKey };

export const INTERVALS: Interval[] = [
  { key: 'm2', semitones: 1 },
  { key: 'M2', semitones: 2, solfege: 're' },
  { key: 'm3', semitones: 3 },
  { key: 'M3', semitones: 4, solfege: 'mi' },
  { key: 'P4', semitones: 5, solfege: 'fa' },
  { key: 'P5', semitones: 7, solfege: 'sol' },
  { key: 'M6', semitones: 9, solfege: 'la' },
  { key: 'M7', semitones: 11, solfege: 'ti' },
  { key: 'P8', semitones: 12, solfege: 'do8' },
];

export const intervalsOf = (set: IntervalSet): Interval[] =>
  set === 'all' ? INTERVALS : INTERVALS.filter((i) => i.solfege != null);

export function intervalName(semitones: number, t: Dict): string {
  const size = Math.abs(semitones);
  const iv = INTERVALS.find((i) => i.semitones === size);
  const name = iv ? t.intervals[iv.key] : t.semitones(size);
  return semitones < 0 ? `↓ ${name}` : name;
}

/** For descending major-scale intervals, the lower (target) note serves as do. */
export function intervalLabel(semitones: number, t: Dict): string {
  const size = Math.abs(semitones);
  const iv = INTERVALS.find((i) => i.semitones === size);
  const name = iv ? t.intervals[iv.key] : t.semitones(size);
  if (!iv?.solfege) return name;
  const upper = t.solfege[iv.solfege];
  return semitones < 0 ? `${upper} → do · ${name}` : `do → ${upper} · ${name}`;
}
