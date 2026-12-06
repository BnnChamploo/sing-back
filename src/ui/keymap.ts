/** Semitone offsets from the lowest visible key. */
export const KEY_OFFSETS: Record<string, number> = {
  z: 0, s: 1, x: 2, d: 3, c: 4, v: 5, g: 6, b: 7, h: 8, n: 9, j: 10, m: 11,
  q: 12, '2': 13, w: 14, '3': 15, e: 16, r: 17, '5': 18, t: 19, '6': 20, y: 21, '7': 22, u: 23, i: 24,
};

export function keyLabels(kbLow: number): Map<number, string> {
  const m = new Map<number, string>();
  for (const [k, off] of Object.entries(KEY_OFFSETS)) m.set(kbLow + off, k.toUpperCase());
  return m;
}
