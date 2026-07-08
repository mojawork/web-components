import { basicError } from './errors';

/** A BASIC runtime value: floats and integers are JS numbers, strings are JS strings. */
export type Value = number | string;

export type VarType = 'float' | 'int' | 'string';

/** Variable type from its name suffix (A → float, A% → int, A$ → string). */
export function varTypeOf(name: string): VarType {
  if (name.endsWith('$')) return 'string';
  if (name.endsWith('%')) return 'int';
  return 'float';
}

export function asNumber(v: Value, line?: number): number {
  if (typeof v !== 'number') throw basicError('TYPE MISMATCH', line);
  return v;
}

export function asString(v: Value, line?: number): string {
  if (typeof v !== 'string') throw basicError('TYPE MISMATCH', line);
  return v;
}

/** Convert a float to a C64 16-bit integer (INT()-style floor, range check). */
export function toInt16(n: number, line?: number): number {
  const i = Math.floor(n);
  if (i < -32768 || i > 32767) throw basicError('ILLEGAL QUANTITY', line);
  return i;
}

/** Convert to a byte 0..255 (for POKE, CHR$, WAIT ...). */
export function toByte(n: number, line?: number): number {
  const i = Math.floor(n);
  if (i < 0 || i > 255) throw basicError('ILLEGAL QUANTITY', line);
  return i;
}

/** Convert to a 16-bit address 0..65535. */
export function toAddress(n: number, line?: number): number {
  const i = Math.floor(n);
  if (i < 0 || i > 65535) throw basicError('ILLEGAL QUANTITY', line);
  return i;
}

const MAX_MAGNITUDE = 1.70141183e38; // C64 float range

/** Guard emulating the C64 float limits → ?OVERFLOW. */
export function checkOverflow(n: number, line?: number): number {
  if (!Number.isFinite(n) || Math.abs(n) > MAX_MAGNITUDE) throw basicError('OVERFLOW', line);
  return n;
}

const MAX_FIXED = 999999999; // largest magnitude printed in fixed notation
const MIN_FIXED = 0.01; // smallest magnitude printed in fixed notation

/**
 * Format a number the way C64 BASIC prints it (without PRINT's trailing space):
 * leading space for values >= 0, '-' otherwise; integers without decimal point;
 * up to 9 significant digits; no leading zero before the decimal point (' .5');
 * scientific notation outside [0.01, 999999999] (e.g. ' 1E+09', '-1.5E-03').
 */
export function formatC64Number(n: number): string {
  const sign = n < 0 || Object.is(n, -0) ? '-' : ' ';
  const a = Math.abs(n);
  if (a === 0) return ' 0';
  let digits: string;
  if (a >= MIN_FIXED && a <= MAX_FIXED + 0.4999999) {
    digits = fixedDigits(a);
  } else {
    digits = scientificDigits(a);
  }
  return sign + digits;
}

function fixedDigits(a: number): string {
  // Round to 9 significant digits, then strip float noise and trailing zeros.
  let s = a.toPrecision(9);
  if (s.includes('e') || s.includes('E')) {
    // toPrecision may switch to exponent form for large integers; expand it.
    s = Number(s).toFixed(0);
  }
  if (s.includes('.')) {
    s = s.replace(/0+$/, '').replace(/\.$/, '');
  }
  if (s.startsWith('0.')) s = s.slice(1); // '.5' instead of '0.5'
  return s;
}

function scientificDigits(a: number): string {
  const exp = Math.floor(Math.log10(a));
  let mantissa = a / Math.pow(10, exp);
  // Guard rounding artifacts like 9.999999995 → 10
  let m = Number(mantissa.toPrecision(9));
  let e = exp;
  if (m >= 10) {
    m /= 10;
    e += 1;
  }
  let ms = m.toString();
  if (ms.includes('.')) ms = ms.replace(/0+$/, '').replace(/\.$/, '');
  const es = `${e < 0 ? '-' : '+'}${String(Math.abs(e)).padStart(2, '0')}`;
  return `${ms}E${es}`;
}

/**
 * VAL(): parse a leading number from a string like the C64 does — skips leading
 * spaces, accepts sign, digits, one decimal point and an exponent; stops at the
 * first character that does not fit. Returns 0 for no number at all.
 */
export function parseC64Number(s: string): number {
  const m = s.trimStart().match(/^[+-]?(\d+(\.\d*)?|\.\d+)(E[+-]?\d{0,2})?/i);
  if (!m || m[0] === '' || m[0] === '+' || m[0] === '-') return 0;
  let text = m[0];
  if (/E[+-]?$/i.test(text)) text = text.replace(/E[+-]?$/i, ''); // '1E' → 1
  const n = Number(text);
  return Number.isNaN(n) ? 0 : n;
}

/** STR$(): identical to the PRINT representation (leading space or '-'). */
export function str$(n: number): string {
  return formatC64Number(n);
}
