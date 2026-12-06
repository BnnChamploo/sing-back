import { describe, expect, it } from 'vitest';
import { CONFIG } from '../config';
import { defaultView, KEYBOARD_SPAN, OCTAVE, offsetForCue, offsetView } from './keyboardView';
import { keyLabels } from './keymap';

describe('键盘视图（固定两个八度）', () => {
  it('默认视图始终是两个八度（24 半音，25 键），起止都是 C，且落在允许边界内', () => {
    for (let low = CONFIG.rangePickLow; low <= CONFIG.rangePickHigh; low++) {
      for (let high = low + 1; high <= CONFIG.rangePickHigh; high++) {
        const v = defaultView({ low, high });
        expect(v.low % 12).toBe(0);
        expect(v.high % 12).toBe(0);
        expect(v.high - v.low).toBe(KEYBOARD_SPAN);
        expect(v.low).toBeGreaterThanOrEqual(CONFIG.keyboardMinMidi);
        expect(v.high).toBeLessThanOrEqual(CONFIG.keyboardMaxMidi);
      }
    }
  });

  it('例：G3–G5 → C4–C6；F#3–G#5 → C4–C6；C3–C5 → C3–C5', () => {
    expect(defaultView({ low: 55, high: 79 })).toEqual({ low: 60, high: 84 });
    expect(defaultView({ low: 54, high: 80 })).toEqual({ low: 60, high: 84 });
    expect(defaultView({ low: 48, high: 72 })).toEqual({ low: 48, high: 72 });
  });

  it('每次按 1 个八度平移，跨度恒为两个八度，且不越过 [keyboardMinMidi, keyboardMaxMidi]', () => {
    const v = { low: 60, high: 84 }; // C4–C6
    expect(offsetView(v, -OCTAVE)).toEqual({ low: 48, high: 72 }); // C3–C5
    expect(offsetView(v, OCTAVE)).toEqual({ low: 72, high: 96 });  // C5–C7
    expect(offsetView(v, 5 * OCTAVE)).toEqual({ low: CONFIG.keyboardMaxMidi - KEYBOARD_SPAN, high: CONFIG.keyboardMaxMidi });
    expect(offsetView(v, -5 * OCTAVE)).toEqual({ low: CONFIG.keyboardMinMidi, high: CONFIG.keyboardMinMidi + KEYBOARD_SPAN });
    expect(offsetView(v, 0)).toEqual(v);
  });

  it('短句跨八度提示键自动移入视图（C3–C6 先选 E5、左移选 E3）', () => {
    const home = defaultView({ low: 48, high: 84 }); // C4–C6 (60–84)
    expect(home).toEqual({ low: 60, high: 84 });
    const s1 = offsetForCue(home, -OCTAVE, 76);
    expect(s1).toBe(0);
    expect(offsetView(home, s1)).toEqual({ low: 60, high: 84 });
    const s2 = offsetForCue(home, s1, 52);
    expect(s2).toBe(-OCTAVE);
    expect(offsetView(home, s2)).toEqual({ low: 48, high: 72 });
    expect(offsetForCue(home, -OCTAVE, 72)).toBe(-OCTAVE);
    expect(offsetForCue(home, 0, 72)).toBe(0);
  });

  it('keeps all 25 shortcuts aligned after a semitone move or an octave jump', () => {
    const shifted = offsetView({ low: 48, high: 72 }, 1);
    expect(shifted).toEqual({ low: 49, high: 73 });
    const shortcuts = keyLabels(shifted.low);
    expect(shortcuts.size).toBe(25);
    expect(shortcuts.get(49)).toBe('Z');
    expect(shortcuts.get(61)).toBe('Q');
    expect(shortcuts.get(73)).toBe('I');
    expect(offsetView(shifted, OCTAVE)).toEqual({ low: 61, high: 85 });
    expect(offsetView(shifted, -1)).toEqual({ low: 48, high: 72 });
  });

  it('keeps a semitone offset when following a phrase cue and clamps at the keyboard limits', () => {
    const home = { low: 48, high: 72 };
    expect(offsetForCue(home, 1, 73)).toBe(1);
    expect(offsetForCue(home, 1, 74)).toBe(13);
    const edge = offsetView(home, 100);
    expect(offsetView(edge, 1)).toEqual(edge);
    expect(offsetView(edge, -1).high).toBe(CONFIG.keyboardMaxMidi - 1);
  });
});
