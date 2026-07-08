import { basicError } from './errors';
import { Keyword } from './tokenizer';
import { Value, asNumber, asString, toAddress, toByte, parseC64Number, str$, checkOverflow } from './values';
import type { ExprEnv } from './expression';

/** BASIC V2 builtin functions usable inside expressions (TAB(/SPC( are PRINT-only). */
export const BUILTIN_FUNCTIONS = new Set<Keyword>([
  'SGN', 'INT', 'ABS', 'USR', 'FRE', 'POS', 'SQR', 'RND', 'LOG', 'EXP',
  'COS', 'SIN', 'TAN', 'ATN', 'PEEK', 'LEN', 'STR$', 'VAL', 'ASC', 'CHR$',
  'LEFT$', 'RIGHT$', 'MID$',
]);

/**
 * The C64 RND generator, injectable/seedable for deterministic tests:
 * RND(x>0) → next pseudo-random, RND(0) → clock-derived (we just advance),
 * RND(x<0) → reseed deterministically from x, then return the first value.
 */
export class C64Random {
  private state: number;

  constructor(seed = 0x2a6259) {
    this.state = seed >>> 0 || 1;
  }

  private lcg(): number {
    this.state = (Math.imul(this.state, 1103515245) + 12345) >>> 0;
    return this.state / 0x100000000;
  }

  next(arg: number): number {
    if (arg < 0) {
      this.state = (Math.abs(Math.floor(arg * 65536)) >>> 0) || 1;
    }
    return this.lcg();
  }
}

function arity(args: Value[], min: number, max: number, line?: number): void {
  if (args.length < min || args.length > max) throw basicError('SYNTAX', line);
}

export function callBuiltin(fn: Keyword, args: Value[], env: ExprEnv): Value {
  const line = env.line;
  const num = (i: number) => asNumber(args[i], line);
  const str = (i: number) => asString(args[i], line);

  switch (fn) {
    case 'SGN':
      arity(args, 1, 1, line);
      return Math.sign(num(0));
    case 'INT':
      arity(args, 1, 1, line);
      return Math.floor(num(0));
    case 'ABS':
      arity(args, 1, 1, line);
      return Math.abs(num(0));
    case 'SQR': {
      arity(args, 1, 1, line);
      const x = num(0);
      if (x < 0) throw basicError('ILLEGAL QUANTITY', line);
      return Math.sqrt(x);
    }
    case 'LOG': {
      arity(args, 1, 1, line);
      const x = num(0);
      if (x <= 0) throw basicError('ILLEGAL QUANTITY', line);
      return Math.log(x);
    }
    case 'EXP':
      arity(args, 1, 1, line);
      return checkOverflow(Math.exp(num(0)), line);
    case 'SIN':
      arity(args, 1, 1, line);
      return Math.sin(num(0));
    case 'COS':
      arity(args, 1, 1, line);
      return Math.cos(num(0));
    case 'TAN':
      arity(args, 1, 1, line);
      return checkOverflow(Math.tan(num(0)), line);
    case 'ATN':
      arity(args, 1, 1, line);
      return Math.atan(num(0));
    case 'RND':
      arity(args, 1, 1, line);
      return env.rnd(num(0));
    case 'PEEK':
      arity(args, 1, 1, line);
      return env.peek(toAddress(num(0), line));
    case 'POS':
      arity(args, 1, 1, line);
      return env.pos();
    case 'FRE':
      arity(args, 1, 1, line);
      return env.fre();
    case 'USR':
      // No machine-language vector in this emulation; authentic stub.
      arity(args, 1, 1, line);
      return 0;
    case 'LEN':
      arity(args, 1, 1, line);
      return str(0).length;
    case 'VAL':
      arity(args, 1, 1, line);
      return parseC64Number(str(0));
    case 'ASC': {
      arity(args, 1, 1, line);
      const s = str(0);
      if (s.length === 0) throw basicError('ILLEGAL QUANTITY', line); // authentic
      return s.charCodeAt(0);
    }
    case 'STR$':
      arity(args, 1, 1, line);
      return str$(num(0));
    case 'CHR$':
      arity(args, 1, 1, line);
      return String.fromCharCode(toByte(num(0), line));
    case 'LEFT$': {
      arity(args, 2, 2, line);
      const n = toByte(num(1), line);
      return str(0).slice(0, n);
    }
    case 'RIGHT$': {
      arity(args, 2, 2, line);
      const n = toByte(num(1), line);
      return n === 0 ? '' : str(0).slice(-n);
    }
    case 'MID$': {
      arity(args, 2, 3, line);
      const s = str(0);
      const start = toByte(num(1), line);
      if (start === 0) throw basicError('ILLEGAL QUANTITY', line);
      const len = args.length === 3 ? toByte(num(2), line) : 255;
      return s.slice(start - 1, start - 1 + len);
    }
    default:
      throw basicError('SYNTAX', line);
  }
}
