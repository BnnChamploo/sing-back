import { createElement, useReducer } from 'react';
import { renderToString } from 'react-dom/server';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { CONFIG } from '../config';
import { steady } from '../judge/fixtures';
import { useExerciseFlow } from './flow';
import { makePhrase, makeSingle, retryOf } from './generator';

type Flow = ReturnType<typeof useExerciseFlow>;
type Options = Parameters<typeof useExerciseFlow>[0];

function runSteps(options: Options, steps: ((flow: Flow) => void)[]) {
  let index = 0;
  function Driver() {
    const flow = useExerciseFlow(options);
    const [, next] = useReducer((n: number) => n + 1, 0);
    steps[index++](flow);
    if (index < steps.length) next();
    return null;
  }
  renderToString(createElement(Driver));
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal('window', { setTimeout });
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

it('logs each finished phrase note once and preserves only those notes when stopped', () => {
  const targets = makePhrase({ low: 48, high: 72 }, [60, 62, 64]);
  const onResult = vi.fn<Options['onResult']>();
  const onDone = vi.fn();
  const origin = Date.now();
  let clockLag = 0;
  const now = () => Date.now() - origin + clockLag;
  const firstStart = 3 * CONFIG.referenceMs + 2 * CONFIG.phraseGapMs + CONFIG.gapMs;
  const firstEnd = firstStart + CONFIG.lockWindowMs;
  const secondEnd = firstEnd + CONFIG.phraseListenMs + 17.25;
  runSteps({ now, pressKey: vi.fn(), onResult, onDone, ignoreOctave: false }, [
    (flow) => flow.start(targets),
    () => vi.advanceTimersByTime(firstStart),
    (flow) => {
      for (const frame of steady(60, CONFIG.lockWindowMs, 0, { startMs: firstStart })) {
        vi.advanceTimersByTime(frame.timeMs - now());
        flow.onFrame(frame);
      }
      expect(onResult).toHaveBeenCalledTimes(1);
      expect(onResult).toHaveBeenCalledWith(targets[0], expect.objectContaining({ grade: 'inTune' }));
    },
    (flow) => {
      expect(flow.state.noteIndex).toBe(1);
      expect(flow.state.listenEndMs).toEqual([firstEnd]);
      clockLag = 17.25;
      vi.advanceTimersByTime(CONFIG.phraseListenMs);
      expect(onResult).toHaveBeenNthCalledWith(2, targets[1], expect.objectContaining({ grade: 'noLock' }));
    },
    (flow) => {
      expect(flow.state.noteIndex).toBe(2);
      expect(flow.state.listenEndMs).toEqual([firstEnd, secondEnd]);
      vi.advanceTimersByTime(25);
      flow.cancel();
      vi.runAllTimers();
    },
    (flow) => {
      expect(flow.state.phase).toBe('idle');
      expect(flow.state.results).toHaveLength(2);
      expect(flow.state.listenEndMs).toEqual([firstEnd, secondEnd, secondEnd + 25]);
      expect(onResult).toHaveBeenCalledTimes(2);
      expect(onDone).not.toHaveBeenCalled();
    },
  ]);
});

it('does not replay saved results after a completed trial or a retry', () => {
  const target = makeSingle({ low: 48, high: 72 }, 60);
  const retry = retryOf(target);
  const onResult = vi.fn<Options['onResult']>();
  const onDone = vi.fn();
  runSteps({ now: Date.now, pressKey: vi.fn(), onResult, onDone, ignoreOctave: false }, [
    (flow) => flow.start([target]),
    () => vi.runAllTimers(),
    (flow) => flow.start([retry]),
    () => vi.runAllTimers(),
    () => {
      expect(onResult.mock.calls.map(([t]) => t.id)).toEqual([target.id, retry.id]);
      expect(onDone).toHaveBeenCalledTimes(2);
    },
  ]);
});
