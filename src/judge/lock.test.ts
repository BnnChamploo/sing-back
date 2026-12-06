import { describe, expect, it } from 'vitest';
import { CONFIG } from '../config';
import type { LockResult, PitchFrame, Target } from '../types';
import { choppy, concat, glide, jittered, lowClarity, silence, steady, wobble } from './fixtures';
import { createLocker, gradeOf } from './lock';
import type { Locker } from './types';

const C4: Target = { id: 1, exercise: 'single', targetMidi: 60, refActualMidi: 60 };

function withConfig<T>(patch: Partial<{ dropoutToleranceMs: number; lockSpreadCents: number }>, fn: () => T): T {
  const cfg = CONFIG as Record<string, unknown>;
  const saved = Object.fromEntries(Object.keys(patch).map((k) => [k, cfg[k]]));
  Object.assign(cfg, patch);
  try { return fn(); } finally { Object.assign(cfg, saved); }
}
const strictDropout = <T>(fn: () => T) => withConfig({ dropoutToleranceMs: 0 }, fn);

function feed(locker: Locker, frames: PitchFrame[]): { result: LockResult; atMs: number } | null {
  for (const f of frames) {
    const result = locker.onFrame(f);
    if (result) return { result, atMs: f.timeMs };
  }
  return null;
}

describe('lock', () => {
  it('1. 稳定偏高 20 cent：300 ms 锁定，inTune，cents ≈ 20', () => {
    const hit = feed(createLocker(C4, false, 0), steady(60, 1000, 20));
    expect(hit).not.toBeNull();
    expect(hit!.atMs).toBe(300);
    expect(hit!.result.grade).toBe('inTune');
    expect(hit!.result.cents).toBeCloseTo(20, 6);
    expect(hit!.result.rawSemitones).toBeCloseTo(0.2, 6);
    expect(hit!.result.timeToLockMs).toBe(300);
    expect(hit!.result.targetId).toBe(1);
    expect(hit!.result.ignoreOctave).toBe(false);
  });

  it('2. 分档：+80 → close，+150 → off，−80 → close；边界含等号', () => {
    expect(feed(createLocker(C4, false, 0), steady(60, 1000, 80))!.result.grade).toBe('close');
    expect(feed(createLocker(C4, false, 0), steady(60, 1000, 150))!.result.grade).toBe('off');
    expect(feed(createLocker(C4, false, 0), steady(60, 1000, -80))!.result.grade).toBe('close');
    // Test exact boundaries directly to avoid rounding during pitch conversion.
    expect(gradeOf(CONFIG.inTuneCents)).toBe('inTune');
    expect(gradeOf(-CONFIG.inTuneCents)).toBe('inTune');
    expect(gradeOf(CONFIG.inTuneCents + 0.01)).toBe('close');
    expect(gradeOf(CONFIG.closeCents)).toBe('close');
    expect(gradeOf(-CONFIG.closeCents)).toBe('close');
    expect(gradeOf(CONFIG.closeCents + 0.01)).toBe('off');
  });

  it('3. listenStartMs 非零：timeToLockMs = 锁定时刻 − listenStartMs', () => {
    const hit = feed(createLocker(C4, false, 1000), steady(60, 1000, 0, { startMs: 1200 }));
    expect(hit!.atMs).toBe(1500);
    expect(hit!.result.timeToLockMs).toBe(500);
  });

  it('4. 帧间隔抖动（48–58 ms）仍能锁定，且不晚于 360 ms（旧规格用窗口跨度算时长，会永不锁定）', () => {
    const hit = feed(createLocker(C4, false, 0), jittered(60, 1500, 10));
    expect(hit).not.toBeNull();
    expect(hit!.atMs).toBeGreaterThanOrEqual(CONFIG.lockWindowMs);
    expect(hit!.atMs).toBeLessThanOrEqual(360);
    expect(hit!.result.cents).toBeCloseTo(10, 6);
  });

  it('5. 音高摆动 ±25 cent（极差 50）：始终不锁；timeout 为 noLock 且 cents 有限', () => {
    const locker = createLocker(C4, false, 0);
    expect(feed(locker, wobble(60, 3950, 25))).toBeNull();
    const r = locker.timeout();
    expect(r.grade).toBe('noLock');
    expect(r.timeToLockMs).toBeNull();
    expect(Number.isFinite(r.cents)).toBe(true);
    expect(Math.abs(r.cents)).toBeCloseTo(25, 6);
  });

  it('6. 中途静音：重新计时，恢复发声 300 ms 后才锁定', () => {
    const frames = concat(
      steady(60, 200),                        // 0–200
      silence(100, { startMs: 250 }),         // 250–350
      steady(60, 1000, 0, { startMs: 400 }),  // 400 onward
    );
    expect(feed(createLocker(C4, false, 0), frames)!.atMs).toBe(700);
  });

  it('7. 帧间断 > maxFrameGapMs：重新计时；恰好等于则不算中断', () => {
    const broken = concat(steady(60, 200), steady(60, 1000, 0, { startMs: 400 }));
    expect(feed(createLocker(C4, false, 0), broken)!.atMs).toBe(700);
    // At the gap limit, the original run and five samples in the sliding window still qualify.
    const edge = concat(steady(60, 200), steady(60, 1000, 0, { startMs: 200 + CONFIG.maxFrameGapMs }));
    expect(feed(createLocker(C4, false, 0), edge)!.atMs).toBe(350);
  });

  it('8. 先滑音后稳定：从稳定起 300 ms 锁定', () => {
    const frames = concat(
      glide(60, 400, -400, 0),                // Reaches the target at 400 ms.
      steady(60, 1000, 0, { startMs: 450 }),
    );
    const hit = feed(createLocker(C4, false, 0), frames);
    expect(hit!.atMs).toBe(700);
    expect(hit!.result.cents).toBeCloseTo(0, 6);
    expect(hit!.result.grade).toBe('inTune');
  });

  it('9. 八度：目标 60 唱 48。ignoreOctave 开 → inTune；关 → off，cents ≈ −1200', () => {
    const on = feed(createLocker(C4, true, 0), steady(48, 1000))!.result;
    expect(on.grade).toBe('inTune');
    expect(on.cents).toBeCloseTo(0, 6);
    expect(on.rawSemitones).toBeCloseTo(-12, 6);
    expect(on.ignoreOctave).toBe(true);

    const off = feed(createLocker(C4, false, 0), steady(48, 1000))!.result;
    expect(off.grade).toBe('off');
    expect(off.cents).toBeCloseTo(-1200, 6);
    expect(off.rawSemitones).toBeCloseTo(-12, 6);
  });

  it('10. 超时保留最后有效样本：唱 150 ms（−70 cent）后静音 → noLock，cents ≈ −70；全程静音 → NaN', () => {
    const sang = createLocker(C4, false, 0);
    expect(feed(sang, concat(steady(60, 150, -70), silence(3750, { startMs: 200 })))).toBeNull();
    const r = sang.timeout();
    expect(r.grade).toBe('noLock');
    expect(r.timeToLockMs).toBeNull();
    expect(r.cents).toBeCloseTo(-70, 6);
    expect(r.rawSemitones).toBeCloseTo(-0.7, 6);

    const mute = createLocker(C4, false, 0);
    expect(feed(mute, silence(3950))).toBeNull();
    const m = mute.timeout();
    expect(m.grade).toBe('noLock');
    expect(m.cents).toBeNaN();
    expect(m.rawSemitones).toBeNaN();
  });

  it('11. f0 非空但 clarity 0.8 的帧按无效处理', () => {
    const all = createLocker(C4, false, 0);
    expect(feed(all, lowClarity(60, 3950))).toBeNull();
    expect(all.timeout().cents).toBeNaN();
    const frames = concat(
      steady(60, 200),
      lowClarity(60, 0, { startMs: 250 }),
      steady(60, 1000, 0, { startMs: 300 }),
    );
    expect(strictDropout(() => feed(createLocker(C4, false, 0), frames))!.atMs).toBe(600);
  });

  it('12. 锁定后继续喂帧返回 null', () => {
    const locker = createLocker(C4, false, 0);
    expect(feed(locker, steady(60, 300))).not.toBeNull();
    expect(feed(locker, steady(60, 1000, 0, { startMs: 350 }))).toBeNull();
  });

  it('peek：只读快照反映当前连续时长 / 极差 / 帧数，静音后归零（断帧容忍为 0）', () => {
    strictDropout(() => {
      const locker = createLocker(C4, false, 0);
      feed(locker, steady(60, 100, 20)); // 0, 50, 100
      expect(locker.peek!()).toEqual({ runMs: 100, spreadCents: 0, frames: 3 });
      feed(locker, silence(0, { startMs: 150 }));
      expect(locker.peek!()).toEqual({ runMs: 0, spreadCents: 0, frames: 0 });
    });
  });

  it('极差阈值：±16 cent（极差 32）在 30 下不锁、在当前默认 35 下锁定；±20 cent（极差 40）在 35 下不锁、在 45 下锁定', () => {
    expect(withConfig({ lockSpreadCents: 30 }, () => feed(createLocker(C4, false, 0), wobble(60, 1000, 16)))).toBeNull();
    const hit35 = feed(createLocker(C4, false, 0), wobble(60, 1000, 16));
    expect(hit35).not.toBeNull();
    expect(hit35!.atMs).toBe(300);
    expect(feed(createLocker(C4, false, 0), wobble(60, 1000, 20))).toBeNull();
    const hit45 = withConfig({ lockSpreadCents: 45 }, () => feed(createLocker(C4, false, 0), wobble(60, 1000, 20)));
    expect(hit45).not.toBeNull();
    expect(hit45!.atMs).toBe(300);
    expect(Math.abs(hit45!.result.cents)).toBeCloseTo(20, 6);
  });
});

describe('未锁定原因', () => {
  function timeoutAfter(frames: PitchFrame[]): LockResult {
    const locker = createLocker(C4, false, 0);
    expect(feed(locker, frames)).toBeNull();
    return locker.timeout();
  }

  it('silent：整个窗口没有有效帧', () => {
    const r = timeoutAfter(silence(3950));
    expect(r.noLockReason).toBe('silent');
    expect(r.longestRunMs).toBe(0);
    expect(r.minSpreadCents).toBeUndefined();
  });

  it('unstable：唱得够久但音高在飘，并给出出现过的最小极差', () => {
    const r = timeoutAfter(wobble(60, 3950, 23));
    expect(r.noLockReason).toBe('unstable');
    expect(r.minSpreadCents).toBeCloseTo(46, 6);
    expect(r.longestRunMs).toBe(3950);
  });

  it('interrupted：有声总时长够，但没有哪一段连续够长（断帧容忍为 0）', () => {
    const r = strictDropout(() => timeoutAfter(choppy(60, 3950, 4, 1)));
    expect(r.noLockReason).toBe('interrupted');
    expect(r.longestRunMs).toBe(150);
    expect(Number.isFinite(r.cents)).toBe(true);
  });

  it('同样的断续输入，断帧容忍 100 ms 时单帧掉帧不打断，300 ms 锁定', () => {
    const hit = withConfig({ dropoutToleranceMs: 100 }, () => feed(createLocker(C4, false, 0), choppy(60, 3950, 4, 1)));
    expect(hit).not.toBeNull();
    expect(hit!.atMs).toBe(300);
  });

  it('tooShort：出声加起来都不够', () => {
    const r = timeoutAfter(concat(steady(60, 180, 0, { stepMs: 60 }), silence(3700, { startMs: 250 })));
    expect(r.noLockReason).toBe('tooShort');
    expect(r.longestRunMs).toBe(180);
  });

  it('优先级：既不稳又断过 → unstable', () => {
    const r = timeoutAfter(concat(
      wobble(60, 600, 23),
      silence(100, { startMs: 650 }),
      steady(60, 150, 0, { startMs: 800 }),
      silence(2900, { startMs: 1000 }),
    ));
    expect(r.noLockReason).toBe('unstable');
  });

  it('帧太稀（每 140 ms 一帧）：时长够、帧数不够 → interrupted', () => {
    const r = timeoutAfter(steady(60, 3920, 0, { stepMs: 140 }));
    expect(r.noLockReason).toBe('interrupted');
    expect(r.longestRunMs).toBe(3920);
  });

  it('锁定的结果没有 noLockReason，但带 longestRunMs', () => {
    const hit = feed(createLocker(C4, false, 0), steady(60, 1000))!;
    expect(hit.result.noLockReason).toBeUndefined();
    expect(hit.result.longestRunMs).toBe(300);
  });
});

describe('断帧容忍 dropoutToleranceMs', () => {
  const withTolerance = <T>(ms: number, fn: () => T): T => withConfig({ dropoutToleranceMs: ms }, fn);
  const oneDropped = concat(steady(60, 200), silence(0, { startMs: 250 }), steady(60, 1000, 0, { startMs: 300 }));

  it('当前值（paramsVersion 3）是 100', () => {
    expect(CONFIG.dropoutToleranceMs).toBe(100);
  });

  it('= 0：单帧掉帧打断连续发声，从恢复起重新数 300 ms', () => {
    expect(withTolerance(0, () => feed(createLocker(C4, false, 0), oneDropped))!.atMs).toBe(600);
  });

  it('= 100：单帧掉帧不打断，按原来的起点在 300 ms 锁定', () => {
    const hit = withTolerance(100, () => feed(createLocker(C4, false, 0), oneDropped))!;
    expect(hit.atMs).toBe(300);
    expect(hit.result.grade).toBe('inTune');
  });

  it('= 100：停得比容忍值久仍然打断', () => {
    const longDrop = concat(steady(60, 200), silence(100, { startMs: 250 }), steady(60, 1000, 0, { startMs: 400 }));
    expect(withTolerance(100, () => feed(createLocker(C4, false, 0), longDrop))!.atMs).toBe(700);
  });
});
