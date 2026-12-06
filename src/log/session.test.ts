import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CONFIG } from '../config';
import type { LockResult, Session, Target } from '../types';
import { addResult, clearSessions, CSV_HEADER, loadRange, loadSessions, newSession, saveRange, saveSession, summarize, toCsv } from './session';

const empty: Session = { sessionId: 'test-session', date: '2000-01-01', rangeLow: 48, rangeHigh: 72, results: [] };

const res = (grade: LockResult['grade'], cents: number, extra: Partial<LockResult> = {}): LockResult => ({
  targetId: 0, cents, rawSemitones: cents / 100, grade,
  timeToLockMs: grade === 'noLock' ? null : 400, ignoreOctave: false, longestRunMs: 300, ...extra,
});
const single = (attempt = 1): Target => ({ id: 0, exercise: 'single', targetMidi: 72, refActualMidi: 84, attempt });
const interval = (assist: 'both' | 'root', attempt = 1): Target => ({
  id: 0, exercise: 'interval', targetMidi: 64, refMidi: 60, refActualMidi: 60, intervalSemitones: 4, assist, attempt,
});

describe('browser storage', () => {
  beforeEach(() => {
    const entries = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      get length() { return entries.size; },
      key: (i: number) => [...entries.keys()][i] ?? null,
      getItem: (key: string) => entries.get(key) ?? null,
      setItem: (key: string, value: string) => { entries.set(key, value); },
      removeItem: (key: string) => { entries.delete(key); },
      clear: () => entries.clear(),
    } satisfies Storage);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it('keeps sessions started at the same instant in independent keys alongside legacy history', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-01-01T12:00:00'));
    const legacy = JSON.stringify([addResult(empty, single(), res('inTune', 2))]);
    localStorage.setItem('singback.sessions', legacy);
    const first = addResult(newSession(48, 72), single(), res('inTune', 1));
    const second = addResult(newSession(48, 72), single(), res('close', 55));
    expect(first.sessionId).not.toBe(second.sessionId);
    expect(saveSession(first)).toBe(true);
    expect(saveSession(second)).toBe(true);
    expect(saveSession(addResult(first, single(), res('inTune', 20)))).toBe(true);
    const saved = loadSessions()!;
    expect(saved).toHaveLength(3);
    expect(saved.find((s) => s.sessionId === first.sessionId)?.results).toHaveLength(2);
    expect(saved.find((s) => s.sessionId === second.sessionId)?.results).toHaveLength(1);
    expect(localStorage.getItem('singback.sessions')).toBe(legacy);
    expect(toCsv(saved).trimEnd().split('\n')).toHaveLength(5);
  });

  it('keeps the last successful save and can retry the complete session after quota exhaustion', () => {
    const first = addResult(empty, single(), res('inTune', 1));
    const next = addResult(first, single(), res('off', 120));
    expect(saveSession(first)).toBe(true);
    vi.spyOn(localStorage, 'setItem').mockImplementationOnce(() => { throw new DOMException('Full', 'QuotaExceededError'); });
    expect(saveSession(next)).toBe(false);
    expect(loadSessions()?.[0].results).toHaveLength(1);
    expect(toCsv([next]).trimEnd().split('\n')).toHaveLength(3);
    expect(saveSession(next)).toBe(true);
    expect(loadSessions()?.[0].results).toHaveLength(2);
  });

  it('reports unreadable history, preserves it on save, and clears only session keys', () => {
    localStorage.setItem('singback.sessions', '{');
    expect(loadSessions()).toBeNull();
    expect(saveSession(addResult(empty, single(), res('inTune', 2)))).toBe(true);
    expect(localStorage.getItem('singback.sessions')).toBe('{');
    localStorage.setItem('singback.lang', 'zh');
    localStorage.setItem('singback.range', '{"low":48,"high":72}');
    vi.spyOn(localStorage, 'removeItem').mockImplementationOnce(() => { throw new DOMException('Denied', 'SecurityError'); });
    expect(clearSessions()).toBe(false);
    expect(clearSessions()).toBe(true);
    expect(loadSessions()).toEqual([]);
    expect(localStorage.getItem('singback.lang')).toBe('zh');
    expect(loadRange()).toEqual({ low: 48, high: 72 });
    vi.spyOn(localStorage, 'getItem').mockImplementationOnce(() => { throw new DOMException('Denied', 'SecurityError'); });
    expect(loadSessions()).toBeNull();
  });

  it('validates stored and incoming ranges and permits automatically captured notes above C6', () => {
    const valid = { low: 36, high: 89 };
    for (const raw of ['{', 'null', '{"low":67,"high":60}', '{"low":0,"high":60}', '{"low":48.5,"high":60}']) {
      localStorage.setItem('singback.range', raw);
      expect(loadRange()).toBeNull();
    }
    expect(saveRange(valid)).toBe(true);
    expect(saveRange({ low: 60, high: 60 })).toBe(false);
    vi.spyOn(localStorage, 'setItem').mockImplementationOnce(() => { throw new DOMException('Full', 'QuotaExceededError'); });
    expect(saveRange({ low: 48, high: 72 })).toBe(false);
    expect(loadRange()).toEqual(valid);
  });
});

describe('CSV', () => {
  it('列名与顺序固定：原 15 列 + 11/20 追加 5 列 + v2 追加 1 列', () => {
    expect(CSV_HEADER).toEqual([
      'session_id', 'date', 'exercise', 'phrase_index', 'ref_midi', 'ref_actual_midi', 'target_midi',
      'interval_semitones', 'cents', 'raw_semitones', 'grade', 'time_to_lock_ms', 'ignore_octave',
      'range_low', 'range_high',
      'attempt', 'assist', 'no_lock_reason', 'longest_run_ms', 'params_version',
      'min_spread_cents',
    ]);
  });

  it('每行列数与表头一致，各列取值正确', () => {
    let s = empty;
    s = addResult(s, interval('both'), res('inTune', 20));
    s = addResult(s, single(2), res('noLock', NaN, { rawSemitones: NaN, noLockReason: 'silent', longestRunMs: 0 }));
    s = addResult(s, { id: 0, exercise: 'phrase', targetMidi: 60, refActualMidi: 60, phraseIndex: 1, attempt: 1 },
      res('noLock', -65, { noLockReason: 'unstable', longestRunMs: 1234.567, minSpreadCents: 46 }));
    const lines = toCsv([s]).trimEnd().split('\n');
    expect(lines).toHaveLength(4);
    for (const l of lines) expect(l.split(',')).toHaveLength(CSV_HEADER.length);
    const v = CONFIG.paramsVersion;
    expect(lines[1]).toBe(`test-session,2000-01-01,interval,,60,60,64,4,20,0.2,inTune,400,false,48,72,1,both,,300,${v},`);
    expect(lines[2]).toBe(`test-session,2000-01-01,single,,,84,72,,,,noLock,,false,48,72,2,,silent,0,${v},`);
    expect(lines[3]).toBe(`test-session,2000-01-01,phrase,1,,60,60,,-65,-0.65,noLock,,false,48,72,1,,unstable,1234.57,${v},46`);
  });

  it('下行音程：interval_semitones 为负数', () => {
    const down: Target = { id: 0, exercise: 'interval', targetMidi: 60, refMidi: 64, refActualMidi: 64, intervalSemitones: -4, assist: 'both', attempt: 1 };
    const line = toCsv([addResult(empty, down, res('inTune', 5))]).trimEnd().split('\n')[1];
    expect(line.split(',')[7]).toBe('-4');
  });

  it('本批之前存下的旧记录（没有新字段）：新列留空，不补值', () => {
    const old = {
      ...empty,
      results: [{ targetId: 1, cents: 10, rawSemitones: 0.1, grade: 'inTune', timeToLockMs: 300, ignoreOctave: false,
        exercise: 'single', targetMidi: 60, refActualMidi: 60 }],
    } as unknown as Session;
    const line = toCsv([old]).trimEnd().split('\n')[1];
    expect(line).toBe('test-session,2000-01-01,single,,,60,60,,10,0.1,inTune,300,false,48,72,,,,,,');
  });
});

describe('汇总', () => {
  it('inTune 率只按首次尝试算；另计重试次数', () => {
    let s = empty;
    s = addResult(s, single(1), res('off', 150));
    s = addResult(s, single(2), res('inTune', 10));
    s = addResult(s, single(1), res('inTune', -20));
    s = addResult(s, single(1), res('noLock', NaN, { noLockReason: 'silent' }));
    const sum = summarize(s);
    expect(sum.n).toBe(4);
    expect(sum.firstAttempts).toBe(3);
    expect(sum.retries).toBe(1);
    expect(sum.inTuneRate).toBeCloseTo(1 / 3, 10);
    expect(sum.noLock).toBe(1);
    expect(sum.meanAbsCents).toBeCloseTo(60, 10); // Mean over all three locked attempts.
  });

  it('音程题按辅助级别分组的 |cents| 均值（未锁定的不算，单音不算）', () => {
    let s = empty;
    s = addResult(s, interval('both'), res('inTune', 10));
    s = addResult(s, interval('both'), res('inTune', -30));
    s = addResult(s, interval('root'), res('close', 80));
    s = addResult(s, interval('root'), res('noLock', 40, { noLockReason: 'unstable' }));
    s = addResult(s, single(), res('off', 200));
    const sum = summarize(s);
    expect(sum.byAssist).toEqual([
      { assist: 'both', n: 2, meanAbsCents: 20 },
      { assist: 'root', n: 1, meanAbsCents: 80 },
    ]);
    expect(sum.byInterval).toEqual([{ semitones: 4, n: 3, meanAbsCents: 40 }]);
  });

  it('按音程分组：上行、下行分开，按大小排，同样大小上行在前', () => {
    const iv = (semi: number): Target => ({
      id: 0, exercise: 'interval', targetMidi: 60 + semi, refMidi: 60, refActualMidi: 60, intervalSemitones: semi, assist: 'both', attempt: 1,
    });
    let s = empty;
    for (const semi of [7, -4, 4, -7]) s = addResult(s, iv(semi), res('inTune', 10));
    expect(summarize(s).byInterval.map((g) => g.semitones)).toEqual([4, -4, 7, -7]);
  });
});
