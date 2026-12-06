import { describe, expect, it } from 'vitest';
import type { FlowState } from '../exercise/flow';
import type { LockResult, PitchFrame, Target } from '../types';
import { createTraceRecorder } from './pitchTraceModel';

const TARGET_ASC: Target = {
  id: 1,
  exercise: 'interval',
  refMidi: 60,
  refActualMidi: 60,
  targetMidi: 64,
  intervalSemitones: 4,
  assist: 'root',
  attempt: 1,
};

const LOCK_RESULT: LockResult = {
  targetId: 1,
  cents: 12,
  rawSemitones: 0.12,
  grade: 'inTune',
  timeToLockMs: 376.2,
  ignoreOctave: false,
  longestRunMs: 349.4,
};

describe('PitchTrace 导出与时序对齐（pitchTraceModel）', () => {
  it('题后修改界面下拉框再导出 JSON：顶层 meta 仍保留该题出题时的设置快照', () => {
    const rec = createTraceRecorder();
    let uiSettings = {
      exercise: 'interval',
      assist: 'root',
      intervalDir: 'asc',
      ignoreOctave: false,
    };
    const getMeta = () => ({ ...uiSettings });

    rec.update(
      { f0: null, rawF0: 0, clarity: 0, rms: 0.001, timeMs: 10 },
      { phase: 'reference', targets: [TARGET_ASC], results: [], noteIndex: 0, listenStartMs: [], listenEndMs: [] },
      getMeta,
    );
    rec.update(
      { f0: 329.63, rawF0: 329.63, clarity: 0.97, rms: 0.05, timeMs: 1326.8 },
      { phase: 'listening', targets: [TARGET_ASC], results: [], noteIndex: 0, listenStartMs: [1300], listenEndMs: [] },
      getMeta,
    );
    const doneFlow: FlowState = {
      phase: 'idle',
      targets: [TARGET_ASC],
      results: [LOCK_RESULT],
      noteIndex: 0,
      listenStartMs: [1300],
      listenEndMs: [1676.2],
    };
    rec.update({ f0: null, rawF0: 0, clarity: 0, rms: 0.001, timeMs: 3200 }, doneFlow, getMeta);

    uiSettings = {
      exercise: 'interval',
      assist: 'both',
      intervalDir: 'desc',
      ignoreOctave: true,
    };
    const doc = rec.buildExportDoc(doneFlow, getMeta, '2026-11-30T00:00:00.000Z');
    expect(doc.mode).toBe('frozen-trial');
    expect(doc.meta).toMatchObject({
      exercise: 'interval',
      assist: 'root',
      intervalDir: 'asc',
      ignoreOctave: false,
      currentTargets: [TARGET_ASC],
      currentResults: [LOCK_RESULT],
    });
  });

  it('监听区间起点与 lock.ts 共用 listenStartMs，不因等待第一帧低估锁定耗时', () => {
    const rec = createTraceRecorder();
    // The 26.8 ms before the first frame counts toward time to lock.
    const listenFlow: FlowState = {
      phase: 'listening',
      targets: [TARGET_ASC],
      results: [],
      noteIndex: 0,
      listenStartMs: [1000],
      listenEndMs: [],
    };
    rec.update({ f0: 329.63, rawF0: 329.63, clarity: 0.96, rms: 0.04, timeMs: 1026.8 }, listenFlow);
    const doneFlow: FlowState = {
      phase: 'result',
      targets: [TARGET_ASC],
      results: [LOCK_RESULT],
      noteIndex: 0,
      listenStartMs: [1000],
      listenEndMs: [1376.2],
    };
    rec.update({ f0: 329.63, rawF0: 329.63, clarity: 0.96, rms: 0.04, timeMs: 1376.2 }, doneFlow);

    const doc = rec.buildExportDoc(doneFlow);
    expect(doc.spans).toHaveLength(1);
    expect(doc.spans[0].startMs).toBe(1000);
    expect(doc.spans[0].lockMs).toBeCloseTo(1376.2, 6);
    expect(doc.spans[0].lockMs! - doc.spans[0].startMs!).toBeCloseTo(376.2, 6);
  });

  it('JSON 导出保留原始浮点精度：rms = 0.004997 不会被四舍五入成 0.005', () => {
    const rec = createTraceRecorder();
    const idleFlow: FlowState = { phase: 'idle', targets: [], results: [], noteIndex: 0, listenStartMs: [], listenEndMs: [] };
    const borderlineRejected: PitchFrame = {
      f0: null,
      rawF0: 440,
      clarity: 1,
      rms: 0.004997,
      timeMs: 123.4567,
    };
    rec.update(borderlineRejected, idleFlow);
    const doc = rec.buildExportDoc(idleFlow);
    expect(doc.frames).toHaveLength(1);
    expect(doc.frames[0].rms).toBe(0.004997);
    expect(doc.frames[0].rms!).toBeLessThan(doc.config.rmsMin);
    expect(doc.frames[0].timeMs).toBe(123.4567);
  });

  it('exports a full timeout window even without microphone frames', () => {
    const rec = createTraceRecorder({ sampleRate: 192000, fftSize: 8192 });
    const timeout: LockResult = { ...LOCK_RESULT, grade: 'noLock', timeToLockMs: null, noLockReason: 'silent' };
    const flow: FlowState = {
      phase: 'result', targets: [TARGET_ASC], results: [timeout], noteIndex: 0,
      listenStartMs: [150], listenEndMs: [4182.5],
    };
    rec.update(null, flow);
    const lateFrame = { f0: null, rms: 0, clarity: 0, timeMs: 4200 };
    rec.update(lateFrame, flow);
    const doc = rec.buildExportDoc(flow);
    expect(doc.config).toMatchObject({ sampleRate: 192000, fftSize: 8192 });
    expect(doc.spans[0]).toMatchObject({ startMs: 150, endMs: 4182.5, lockMs: null });
    expect(doc.frames).toEqual([]);
  });

  it('assigns a frame delivered at a phrase transition to the window that heard it', () => {
    const rec = createTraceRecorder();
    const targets = [TARGET_ASC, { ...TARGET_ASC, id: 2, targetMidi: 67 }];
    const timeout: LockResult = { ...LOCK_RESULT, grade: 'noLock', timeToLockMs: null, noLockReason: 'silent' };
    const first: FlowState = {
      phase: 'listening', targets, results: [], noteIndex: 0, listenStartMs: [100], listenEndMs: [],
    };
    const second: FlowState = { ...first, noteIndex: 1, results: [timeout], listenStartMs: [100, 4104], listenEndMs: [4103] };
    const frameAt = (timeMs: number) => ({ f0: null, rms: 0, clarity: 0, timeMs });
    rec.update(frameAt(3100), first);
    rec.update(frameAt(4125), second);
    const done: FlowState = {
      ...second, phase: 'result', results: [timeout, { ...timeout, targetId: 2 }], listenEndMs: [4103, 6113],
    };
    rec.update(frameAt(6140), done);
    const doc = rec.buildExportDoc(done);
    expect(doc.frames.map((f) => [f.timeMs, f.noteIndex])).toEqual([[3100, 0], [4125, 1]]);
    expect(doc.spans.map((s) => [s.endMs, s.lockMs])).toEqual([[4103, null], [6113, null]]);
  });

  it('freezes a partially completed phrase at the time the singer stopped', () => {
    const rec = createTraceRecorder();
    const flow: FlowState = {
      phase: 'listening', noteIndex: 1, targets: [TARGET_ASC, { ...TARGET_ASC, id: 2 }],
      results: [LOCK_RESULT], listenStartMs: [1000, 1377], listenEndMs: [1376.2],
    };
    const frame = { f0: 329.63, clarity: 0.96, rms: 0.04, timeMs: 1500 };
    rec.update(frame, flow);
    const stopped: FlowState = { ...flow, phase: 'idle', listenEndMs: [1376.2, 1550] };
    rec.update(frame, stopped);
    const view = rec.update({ ...frame, timeMs: 1600 }, stopped);
    expect(view.isFrozen).toBe(true);
    expect(view.spans[1]).toMatchObject({ endMs: 1550, lockMs: null, result: null });
    const doc = rec.buildExportDoc(stopped);
    expect(doc.frames.map((f) => f.timeMs)).toEqual([1500]);
    expect(doc.spans[1].endMs).toBe(1550);
  });
});
