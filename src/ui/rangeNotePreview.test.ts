import { describe, expect, it } from 'vitest';
import { updateRangeNotePreview, type RangeNotePreview } from './rangeNotePreview';

function follow(samples: [number, number | null][]): (number | null)[] {
  let preview: RangeNotePreview | null = null;
  return samples.map(([timeMs, midi]) => {
    const f0 = midi == null ? null : 440 * 2 ** ((midi - 69) / 12);
    preview = updateRangeNotePreview(preview, { timeMs, f0, clarity: 1, rms: 0.1 });
    return preview.midi;
  });
}

describe('range note preview', () => {
  it('rejects an isolated D2 before or during a steady D3 but shows a sustained D2', () => {
    expect(follow([[0, 38], [50, 50], [100, 50], [150, 38], [200, 50], [250, 38], [300, 38]]))
      .toEqual([null, null, 50, 50, 50, 50, 38]);
  });

  it('clears on lost pitch, an extended gap, or several conflicting notes', () => {
    expect(follow([[0, 38], [50, 38], [100, 51], [150, 57], [200, 57], [250, null], [300, 57], [350, 57], [600, 57]]))
      .toEqual([null, 38, 38, null, 57, null, null, 57, null]);
  });
});
