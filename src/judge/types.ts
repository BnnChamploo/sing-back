import type { LockResult, PitchFrame, Target } from '../types';

export type LockerPeek = { runMs: number; spreadCents: number; frames: number };

/** Use one locker per listening window. onFrame emits at most one result. Call timeout if the window expires first. */
export type Locker = {
  onFrame(frame: PitchFrame): LockResult | null;
  timeout(): LockResult;
  /** Read-only snapshot for the debug display. */
  peek?(): LockerPeek;
};

export type CreateLocker = (
  target: Target,
  ignoreOctave: boolean,
  /** Start of listening, measured on the same session clock as the frames. */
  listenStartMs: number,
) => Locker;
