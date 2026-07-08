/**
 * PETSCII ↔ screen-code ↔ unicode tables for the uppercase/graphics charset.
 *
 * Screen codes are what lives in screen RAM (PEEK(1024) of an '@' is 0);
 * PETSCII is the character set PRINT/CHR$ operate on. Unicode glyphs use the
 * box-drawing / block-elements / legacy-computing equivalents so the screen
 * model renders sensibly in any monospace font.
 */

/** PETSCII control codes handled by the screen (subset used by BASIC). */
export const PETSCII = {
  RETURN: 13,
  HOME: 19,
  CLR: 147,
  DOWN: 17,
  UP: 145,
  RIGHT: 29,
  LEFT: 157,
  RVS_ON: 18,
  RVS_OFF: 146,
  DEL: 20,
  INST: 148,
} as const;

/** PETSCII color codes → color index 0-15. */
export const PETSCII_COLORS: Record<number, number> = {
  144: 0, // black
  5: 1, // white
  28: 2, // red
  159: 3, // cyan
  156: 4, // purple
  30: 5, // green
  31: 6, // blue
  158: 7, // yellow
  129: 8, // orange
  149: 9, // brown
  150: 10, // light red
  151: 11, // dark grey
  152: 12, // grey
  153: 13, // light green
  154: 14, // light blue
  155: 15, // light grey
};

/** Unicode glyphs for screen codes 0-127 (uppercase/graphics set). */
const SCREEN_GLYPHS =
  '@ABCDEFGHIJKLMNOPQRSTUVWXYZ[£]↑←' + // 0-31
  ' !"#$%&\'()*+,-./0123456789:;<=>?' + // 32-63
  '─♠🭲🭸🭷🭶🭺🭱🭴╮╰╯🭼╲╱🭽🭾●🭻♥🭰╭╳○♣🭵♦┼🮌│π◥' + // 64-95
  ' ▌▄▔▁▏▒▕🮏◤🮇├▗└┐▂┌┴┬┤▎▍🮈🮂🮃▃🭿▖▝┘▘▚'; // 96-127

const GLYPH_TABLE: number[] = Array.from(SCREEN_GLYPHS).map((ch) => ch.codePointAt(0)!);

/** Screen code (0-127, reverse bit stripped) → unicode codepoint. */
export function screenCodeToGlyph(code: number): number {
  return GLYPH_TABLE[code & 0x7f] ?? 63;
}

/** Printable PETSCII code → screen code, or undefined for control codes. */
export function petsciiToScreenCode(p: number): number | undefined {
  if (p >= 32 && p <= 63) return p;
  if (p >= 64 && p <= 95) return p - 64;
  if (p >= 96 && p <= 127) return p - 32;
  if (p >= 160 && p <= 191) return p - 64;
  if (p >= 192 && p <= 254) return p - 128;
  if (p === 255) return 94; // π
  return undefined; // 0-31 / 128-159 are control codes
}

/** Lowercase ASCII → PETSCII uppercase letters (the C64 keyboard writes uppercase). */
export function asciiToPetscii(code: number): number {
  if (code >= 97 && code <= 122) return code - 32;
  return code;
}
