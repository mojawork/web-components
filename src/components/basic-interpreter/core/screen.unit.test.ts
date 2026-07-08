import { describe, it, expect } from '@stencil/vitest';

import { Memory } from './memory';
import { C64_PALETTE } from './palette';
import { petsciiToScreenCode, screenCodeToGlyph } from './petscii';
import { Screen64, COLS, ROWS } from './screen';

describe('petscii tables', () => {
  it('maps printable PETSCII to screen codes', () => {
    expect(petsciiToScreenCode(65)).toBe(1); // 'A'
    expect(petsciiToScreenCode(64)).toBe(0); // '@'
    expect(petsciiToScreenCode(32)).toBe(32); // space
    expect(petsciiToScreenCode(209)).toBe(81); // shift-Q graphics ball
    expect(petsciiToScreenCode(13)).toBeUndefined(); // control
  });
  it('maps screen codes to glyphs', () => {
    expect(String.fromCodePoint(screenCodeToGlyph(1))).toBe('A');
    expect(String.fromCodePoint(screenCodeToGlyph(81))).toBe('●');
    expect(String.fromCodePoint(screenCodeToGlyph(83))).toBe('♥');
    expect(String.fromCodePoint(screenCodeToGlyph(81 | 0x80))).toBe('●'); // reverse bit stripped
  });
  it('palette has the 16 hardware colors', () => {
    expect(C64_PALETTE).toHaveLength(16);
    expect(C64_PALETTE[6]).toBe('#352879'); // blue
  });
});

describe('Screen64 — printing', () => {
  it('prints text at the cursor and advances', () => {
    const s = new Screen64();
    s.printText('HELLO');
    expect(s.rowText(0).startsWith('HELLO')).toBe(true);
    expect(s.cursorCol).toBe(5);
  });

  it('uppercases lowercase input like the C64 keyboard', () => {
    const s = new Screen64();
    s.printText('hi');
    expect(s.rowText(0).startsWith('HI')).toBe(true);
  });

  it('wraps at column 40', () => {
    const s = new Screen64();
    s.printText('X'.repeat(45));
    expect(s.rowText(0)).toBe('X'.repeat(40));
    expect(s.rowText(1).startsWith('XXXXX')).toBe(true);
    expect(s.cursorRow).toBe(1);
  });

  it('scrolls when printing past the bottom row', () => {
    const s = new Screen64();
    for (let i = 0; i < ROWS; i++) s.printText(`L${i}\r`);
    // 25 newlines have scrolled L0 off; L1 is now the top row.
    expect(s.rowText(0).startsWith('L1')).toBe(true);
    expect(s.cursorRow).toBe(ROWS - 1);
  });

  it('stores non-PETSCII unicode as glyph with screen code 63 behind it', () => {
    const s = new Screen64();
    s.printText('ᗧ');
    expect(s.rowText(0).startsWith('ᗧ')).toBe(true);
    expect(s.chars[0]).toBe(63);
  });
});

describe('Screen64 — control codes', () => {
  it('CHR$(147) clears, CHR$(19) homes', () => {
    const s = new Screen64();
    s.printText('ABC');
    s.writePetscii(147);
    expect(s.text().trim()).toBe('');
    s.printText('XY');
    s.writePetscii(19);
    expect(s.cursorRow).toBe(0);
    expect(s.cursorCol).toBe(0);
    expect(s.rowText(0).startsWith('XY')).toBe(true);
  });

  it('cursor moves: down, up, right, left', () => {
    const s = new Screen64();
    s.writePetscii(17); // down
    s.writePetscii(29); // right
    expect([s.cursorRow, s.cursorCol]).toEqual([1, 1]);
    s.writePetscii(145); // up
    s.writePetscii(157); // left
    expect([s.cursorRow, s.cursorCol]).toEqual([0, 0]);
  });

  it('reverse video sets bit 7 in screen RAM until RVS OFF or RETURN', () => {
    const s = new Screen64();
    s.writePetscii(18); // RVS ON
    s.printText('A');
    expect(s.chars[0]).toBe(1 | 0x80);
    s.writePetscii(146); // RVS OFF
    s.printText('B');
    expect(s.chars[1]).toBe(2);
    s.writePetscii(18);
    s.writePetscii(13); // RETURN cancels reverse
    s.printText('C');
    expect(s.chars[s.offsetOf(1, 0)]).toBe(3);
  });

  it('color codes switch the current color', () => {
    const s = new Screen64();
    s.writePetscii(5); // white
    s.printText('A');
    expect(s.color[0]).toBe(1);
    s.writePetscii(28); // red
    s.printText('B');
    expect(s.color[1]).toBe(2);
  });
});

describe('Memory — PEEK/POKE dispatch', () => {
  it('screen RAM round-trips and renders', () => {
    const s = new Screen64();
    const m = new Memory(s);
    m.poke(1024, 1); // 'A' screen code at top-left
    expect(m.peek(1024)).toBe(1);
    expect(s.rowText(0).startsWith('A')).toBe(true);
  });

  it('color RAM, border and background registers are live', () => {
    const s = new Screen64();
    const m = new Memory(s);
    m.poke(55296, 2);
    expect(s.color[0]).toBe(2);
    m.poke(53280, 0);
    m.poke(53281, 15);
    expect(s.border).toBe(0);
    expect(s.background).toBe(15);
    expect(m.peek(53280)).toBe(0);
    expect(m.peek(53281)).toBe(15);
  });

  it('cursor color at 646 and current key at 197/203', () => {
    const s = new Screen64();
    const m = new Memory(s, () => 10);
    m.poke(646, 1);
    expect(s.currentColor).toBe(1);
    expect(m.peek(197)).toBe(10);
    expect(m.peek(203)).toBe(10);
  });

  it('arbitrary addresses behave as plain RAM', () => {
    const m = new Memory(new Screen64());
    expect(m.peek(49152)).toBe(0);
    m.poke(49152, 99);
    expect(m.peek(49152)).toBe(99);
  });

  it('screen text uses full 40-column rows', () => {
    const s = new Screen64();
    expect(s.rowText(0)).toHaveLength(COLS);
  });
});
