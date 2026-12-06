import { CONFIG } from '../config';
import { isVocalRange } from '../exercise/vocalRange';
import type { Assist, LockResult, Session, Target } from '../types';

export type ResultRow = Session['results'][number];

const LEGACY_SESSIONS_KEY = 'singback.sessions';
const SESSION_PREFIX = 'singback.session.';
const RANGE_KEY = 'singback.range';

const pad = (n: number) => String(n).padStart(2, '0');

export function newSession(rangeLow: number, rangeHigh: number): Session {
  const d = new Date();
  const date = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  return {
    sessionId: `${date}T${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}-${crypto.randomUUID()}`,
    date,
    rangeLow,
    rangeHigh,
    results: [],
  };
}

export function addResult(s: Session, t: Target, r: LockResult): Session {
  const row: ResultRow = {
    ...r,
    exercise: t.exercise,
    targetMidi: t.targetMidi,
    refMidi: t.refMidi,
    refActualMidi: t.refActualMidi,
    intervalSemitones: t.intervalSemitones,
    phraseIndex: t.phraseIndex,
    assist: t.assist,
    attempt: t.attempt ?? 1,
    paramsVersion: CONFIG.paramsVersion,
  };
  return { ...s, results: [...s.results, row] };
}

export type Summary = {
  n: number;                 // Includes retries.
  firstAttempts: number;
  retries: number;
  inTuneRate: number;        // Fraction of first attempts graded in tune.
  meanAbsCents: number;      // Locked attempts, including retries.
  medianAbsCents: number;    // Locked attempts, including retries.
  noLock: number;
  byInterval: Array<{ semitones: number; n: number; meanAbsCents: number }>;
  byAssist: Array<{ assist: Assist; n: number; meanAbsCents: number }>;
  octaveErrors: number;      // |raw_semitones| ≥ 6
};

const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : NaN);
const median = (xs: number[]) => {
  if (!xs.length) return NaN;
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

function groupAbs<K>(rows: ResultRow[], keyOf: (r: ResultRow) => K | undefined): Map<K, number[]> {
  const groups = new Map<K, number[]>();
  for (const r of rows) {
    const k = keyOf(r);
    if (k == null) continue;
    const g = groups.get(k) ?? [];
    g.push(Math.abs(r.cents));
    groups.set(k, g);
  }
  return groups;
}

export function summarize(s: Session): Summary {
  const rows = s.results;
  const locked = rows.filter((r) => r.grade !== 'noLock' && Number.isFinite(r.cents));
  const abs = locked.map((r) => Math.abs(r.cents));
  // Rows saved before retry tracking count as first attempts.
  const first = rows.filter((r) => (r.attempt ?? 1) === 1);
  const byInterval = groupAbs(locked, (r) => r.intervalSemitones);
  const byAssist = groupAbs(locked, (r) => (r.exercise === 'interval' ? r.assist : undefined));
  return {
    n: rows.length,
    firstAttempts: first.length,
    retries: rows.length - first.length,
    inTuneRate: first.length ? first.filter((r) => r.grade === 'inTune').length / first.length : NaN,
    meanAbsCents: mean(abs),
    medianAbsCents: median(abs),
    noLock: rows.filter((r) => r.grade === 'noLock').length,
    byInterval: [...byInterval.entries()]
      // Break ties by listing ascending intervals first.
      .sort((a, b) => Math.abs(a[0]) - Math.abs(b[0]) || b[0] - a[0])
      .map(([semitones, xs]) => ({ semitones, n: xs.length, meanAbsCents: mean(xs) })),
    byAssist: (['both', 'root'] as const)
      .filter((a) => byAssist.has(a))
      .map((assist) => ({ assist, n: byAssist.get(assist)!.length, meanAbsCents: mean(byAssist.get(assist)!) })),
    octaveErrors: rows.filter((r) => Number.isFinite(r.rawSemitones) && Math.abs(r.rawSemitones) >= 6).length,
  };
}

// Append new CSV fields to preserve the column order used by older exports.
export const CSV_HEADER = [
  'session_id', 'date', 'exercise', 'phrase_index', 'ref_midi', 'ref_actual_midi', 'target_midi',
  'interval_semitones', 'cents', 'raw_semitones', 'grade', 'time_to_lock_ms', 'ignore_octave',
  'range_low', 'range_high',
  'attempt', 'assist', 'no_lock_reason', 'longest_run_ms', 'params_version',
  'min_spread_cents',
] as const;

const cell = (v: unknown): string => {
  if (v == null) return '';
  if (typeof v === 'number') return Number.isFinite(v) ? String(Math.round(v * 100) / 100) : '';
  return String(v);
};

export function toCsv(sessions: Session[]): string {
  const lines = [CSV_HEADER.join(',')];
  for (const s of sessions) {
    for (const r of s.results) {
      lines.push([
        s.sessionId, s.date, r.exercise, r.phraseIndex,
        r.refMidi, r.refActualMidi, r.targetMidi,
        r.intervalSemitones, r.cents, r.rawSemitones, r.grade, r.timeToLockMs, r.ignoreOctave,
        s.rangeLow, s.rangeHigh,
        r.attempt, r.assist, r.noLockReason, r.longestRunMs, r.paramsVersion,
        r.minSpreadCents,
      ].map(cell).join(','));
    }
  }
  return lines.join('\n') + '\n';
}

export function downloadText(filename: string, text: string, type = 'text/csv;charset=utf-8') {
  const blob = new Blob([text], { type });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export function isSessionStorageKey(key: string | null): boolean {
  return key === null || key === LEGACY_SESSIONS_KEY || key.startsWith(SESSION_PREFIX);
}

function sessionKeys(storage: Storage): string[] {
  const keys: string[] = [];
  for (let i = 0; i < storage.length; i++) {
    const key = storage.key(i);
    if (key?.startsWith(SESSION_PREFIX)) keys.push(key);
  }
  return keys;
}

function isStoredSession(value: unknown): value is Session {
  if (typeof value !== 'object' || value === null) return false;
  const s = value as Partial<Session>;
  return typeof s.sessionId === 'string' && typeof s.date === 'string'
    && Array.isArray(s.results) && s.results.every((r) => r !== null && typeof r === 'object');
}

export function loadSessions(): Session[] | null {
  try {
    const legacy: unknown = JSON.parse(localStorage.getItem(LEGACY_SESSIONS_KEY) ?? '[]');
    if (!Array.isArray(legacy) || !legacy.every(isStoredSession)) return null;
    const all = new Map<string, Session>(legacy.map((s) => [s.sessionId, s]));
    for (const key of sessionKeys(localStorage)) {
      const raw = localStorage.getItem(key);
      if (raw === null) continue;
      const s: unknown = JSON.parse(raw);
      if (!isStoredSession(s) || key !== SESSION_PREFIX + s.sessionId) return null;
      all.set(s.sessionId, s);
    }
    return [...all.values()];
  } catch {
    return null;
  }
}

export function saveSession(s: Session): boolean {
  if (!s.results.length) return true;
  try {
    // Separate keys let two tabs save independent sessions without a read-modify-write race.
    localStorage.setItem(SESSION_PREFIX + s.sessionId, JSON.stringify(s));
    return true;
  } catch {
    return false;
  }
}

export function clearSessions(): boolean {
  try {
    for (const key of sessionKeys(localStorage)) localStorage.removeItem(key);
    localStorage.removeItem(LEGACY_SESSIONS_KEY);
    return true;
  } catch {
    return false;
  }
}

export function loadRange(): { low: number; high: number } | null {
  try {
    const r = JSON.parse(localStorage.getItem(RANGE_KEY) ?? 'null');
    return isVocalRange(r) ? r : null;
  } catch {
    return null;
  }
}

export function saveRange(r: { low: number; high: number }): boolean {
  if (!isVocalRange(r)) return false;
  try {
    localStorage.setItem(RANGE_KEY, JSON.stringify(r));
    return true;
  } catch {
    return false;
  }
}
