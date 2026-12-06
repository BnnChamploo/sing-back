import { midiOf } from '../audio/pitch';
import { CONFIG } from '../config';

export type Range = { low: number; high: number };

const lowestNote = Math.max(CONFIG.rangePickLow, Math.ceil(midiOf(CONFIG.f0MinHz)));
const highestNote = Math.floor(midiOf(CONFIG.f0MaxHz));

export function isVocalNote(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= lowestNote && value <= highestNote;
}

export function isVocalRange(value: unknown): value is Range {
  if (!value || typeof value !== 'object' || !('low' in value) || !('high' in value)) return false;
  return isVocalNote(value.low) && isVocalNote(value.high) && value.low < value.high;
}

export function parseRangeOption(value: string): number | null {
  const note = Number(value);
  return value !== '' && isVocalNote(note) ? note : null;
}
