// Positions are measured in white-key widths. Black keys straddle the natural-key seam.
const WHITE_KEY_AT = [0, 1, 1, 2, 2, 3, 4, 4, 5, 5, 6, 6];
const BLACK_PITCHES = new Set([1, 3, 6, 8, 10]);

export function pianoKey(midi: number) {
  const pitch = ((midi % 12) + 12) % 12;
  const seam = Math.floor(midi / 12) * 7 + WHITE_KEY_AT[pitch];
  const black = BLACK_PITCHES.has(pitch);
  const width = black ? 0.6 : 1;
  return { midi, black, left: black ? seam - width / 2 : seam, width };
}
