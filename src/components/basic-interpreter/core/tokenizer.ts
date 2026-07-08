import { basicError } from './errors';

/**
 * Line tokenizer ("crunching") faithful to C64 BASIC V2:
 * keywords are matched greedily at any position without requiring whitespace
 * (FORI=1TO10 works, and TOTAL crunches to TO + TAL — authentic behaviour),
 * matching follows the original ROM token-table order (INPUT# before INPUT,
 * GO last so "GO TO" works), '?' is shorthand for PRINT, and crunching is
 * suspended inside string literals, after REM, and inside DATA items.
 */

export type Keyword =
  | 'END' | 'FOR' | 'NEXT' | 'DATA' | 'INPUT#' | 'INPUT' | 'DIM' | 'READ'
  | 'LET' | 'GOTO' | 'RUN' | 'IF' | 'RESTORE' | 'GOSUB' | 'RETURN' | 'REM'
  | 'STOP' | 'ON' | 'WAIT' | 'LOAD' | 'SAVE' | 'VERIFY' | 'DEF' | 'POKE'
  | 'PRINT#' | 'PRINT' | 'CONT' | 'LIST' | 'CLR' | 'CMD' | 'SYS' | 'OPEN'
  | 'CLOSE' | 'GET' | 'NEW' | 'TAB(' | 'TO' | 'FN' | 'SPC(' | 'THEN' | 'NOT'
  | 'STEP' | 'AND' | 'OR' | 'SGN' | 'INT' | 'ABS' | 'USR' | 'FRE' | 'POS'
  | 'SQR' | 'RND' | 'LOG' | 'EXP' | 'COS' | 'SIN' | 'TAN' | 'ATN' | 'PEEK'
  | 'LEN' | 'STR$' | 'VAL' | 'ASC' | 'CHR$' | 'LEFT$' | 'RIGHT$' | 'MID$'
  | 'GO';

/** ROM token-table order (matters: INPUT# before INPUT, GO last). */
const KEYWORDS: Keyword[] = [
  'END', 'FOR', 'NEXT', 'DATA', 'INPUT#', 'INPUT', 'DIM', 'READ', 'LET',
  'GOTO', 'RUN', 'IF', 'RESTORE', 'GOSUB', 'RETURN', 'REM', 'STOP', 'ON',
  'WAIT', 'LOAD', 'SAVE', 'VERIFY', 'DEF', 'POKE', 'PRINT#', 'PRINT', 'CONT',
  'LIST', 'CLR', 'CMD', 'SYS', 'OPEN', 'CLOSE', 'GET', 'NEW', 'TAB(', 'TO',
  'FN', 'SPC(', 'THEN', 'NOT', 'STEP', 'AND', 'OR', 'SGN', 'INT', 'ABS',
  'USR', 'FRE', 'POS', 'SQR', 'RND', 'LOG', 'EXP', 'COS', 'SIN', 'TAN', 'ATN',
  'PEEK', 'LEN', 'STR$', 'VAL', 'ASC', 'CHR$', 'LEFT$', 'RIGHT$', 'MID$', 'GO',
];

export type Token =
  | { kind: 'keyword'; word: Keyword; pos: number }
  | { kind: 'number'; value: number; pos: number }
  | { kind: 'string'; value: string; pos: number }
  | { kind: 'ident'; name: string; pos: number }
  | { kind: 'op'; op: string; pos: number }
  /** Raw tail after REM, or one raw DATA segment (parser splits the items). */
  | { kind: 'raw'; text: string; pos: number };

/** {CLR}-style escapes in string literals → PETSCII control codes. */
const PETSCII_ESCAPES: Record<string, number> = {
  'CLR': 147, 'HOME': 19, 'DOWN': 17, 'UP': 145, 'LEFT': 157, 'RIGHT': 29,
  'RVS ON': 18, 'RVON': 18, 'RVS OFF': 146, 'RVOF': 146, 'DEL': 20, 'INST': 148,
  'BLK': 144, 'WHT': 5, 'RED': 28, 'CYN': 159, 'PUR': 156, 'GRN': 30,
  'BLU': 31, 'YEL': 158, 'ORNG': 129, 'BRN': 149, 'LRED': 150, 'GRY1': 151,
  'GRY2': 152, 'LGRN': 153, 'LBLU': 154, 'GRY3': 155, 'PI': 255,
};

const TWO_CHAR_OPS = ['<=', '>=', '<>', '=<', '=>', '><'];
const NORMALIZED_OPS: Record<string, string> = { '=<': '<=', '=>': '>=', '><': '<>' };
const SINGLE_OPS = '+-*/^=<>(),;:#';

export function tokenize(line: string): Token[] {
  const tokens: Token[] = [];
  const src = line;
  let i = 0;

  const isDigit = (c: string) => c >= '0' && c <= '9';
  const isLetter = (c: string) => (c >= 'A' && c <= 'Z') || (c >= 'a' && c <= 'z');

  while (i < src.length) {
    const c = src[i];

    if (c === ' ' || c === '\t') {
      i++;
      continue;
    }

    // String literal — runs to the closing quote or end of line (authentic).
    if (c === '"') {
      const start = i;
      i++;
      let value = '';
      while (i < src.length && src[i] !== '"') {
        if (src[i] === '{') {
          const close = src.indexOf('}', i);
          const name = close > i ? src.slice(i + 1, close).toUpperCase() : '';
          if (close > i && PETSCII_ESCAPES[name] !== undefined) {
            value += String.fromCharCode(PETSCII_ESCAPES[name]);
            i = close + 1;
            continue;
          }
        }
        value += src[i];
        i++;
      }
      if (i < src.length) i++; // skip closing quote
      tokens.push({ kind: 'string', value, pos: start });
      continue;
    }

    // Number literal. A leading digit or a '.' followed by a digit.
    if (isDigit(c) || (c === '.' && isDigit(src[i + 1] ?? ''))) {
      const start = i;
      while (i < src.length && isDigit(src[i])) i++;
      if (src[i] === '.') {
        i++;
        while (i < src.length && isDigit(src[i])) i++;
      }
      if ((src[i] === 'E' || src[i] === 'e') && (isDigit(src[i + 1] ?? '') || (('+-'.includes(src[i + 1] ?? '')) && isDigit(src[i + 2] ?? '')))) {
        i += src[i + 1] === '+' || src[i + 1] === '-' ? 2 : 1;
        while (i < src.length && isDigit(src[i])) i++;
      }
      tokens.push({ kind: 'number', value: Number(src.slice(start, i)), pos: start });
      continue;
    }

    // '?' is PRINT shorthand.
    if (c === '?') {
      tokens.push({ kind: 'keyword', word: 'PRINT', pos: i });
      i++;
      continue;
    }

    // Keyword crunch (ROM table order, case-insensitive, no whitespace needed).
    if (isLetter(c)) {
      const rest = src.slice(i).toUpperCase();
      const keyword = KEYWORDS.find((k) => rest.startsWith(k));
      if (keyword) {
        tokens.push({ kind: 'keyword', word: keyword, pos: i });
        i += keyword.length;
        if (keyword === 'REM') {
          tokens.push({ kind: 'raw', text: src.slice(i), pos: i });
          i = src.length;
        } else if (keyword === 'DATA') {
          i = consumeDataSegment(src, i, tokens);
        }
        continue;
      }
      // Identifier: letters/digits (stopping at any keyword occurrence — authentic
      // crunching means variable names cannot contain keywords), optional %/$ suffix.
      const start = i;
      let name = '';
      while (i < src.length && (isLetter(src[i]) || isDigit(src[i]))) {
        const ahead = src.slice(i).toUpperCase();
        if (name.length > 0 && KEYWORDS.some((k) => ahead.startsWith(k))) break;
        name += src[i].toUpperCase();
        i++;
      }
      if (src[i] === '%' || src[i] === '$') {
        name += src[i];
        i++;
      }
      tokens.push({ kind: 'ident', name, pos: start });
      continue;
    }

    // Operators / punctuation.
    const two = src.slice(i, i + 2);
    if (TWO_CHAR_OPS.includes(two)) {
      tokens.push({ kind: 'op', op: NORMALIZED_OPS[two] ?? two, pos: i });
      i += 2;
      continue;
    }
    if (SINGLE_OPS.includes(c)) {
      tokens.push({ kind: 'op', op: c, pos: i });
      i++;
      continue;
    }
    if (c === 'π') {
      tokens.push({ kind: 'number', value: Math.PI, pos: i });
      i++;
      continue;
    }

    throw basicError('SYNTAX');
  }

  return tokens;
}

/**
 * DATA consumes raw text up to an unquoted ':' or the end of the line;
 * the parser splits the raw segment into items.
 */
function consumeDataSegment(src: string, i: number, tokens: Token[]): number {
  const start = i;
  let inQuotes = false;
  while (i < src.length) {
    const c = src[i];
    if (c === '"') inQuotes = !inQuotes;
    else if (c === ':' && !inQuotes) break;
    i++;
  }
  tokens.push({ kind: 'raw', text: src.slice(start, i), pos: start });
  return i;
}
