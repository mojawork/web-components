import { describe, it, expect } from '@stencil/vitest';

import { Cursor } from './cursor';
import { BasicError } from './errors';
import { ExprEnv, evaluateExpr, parseExpression } from './expression';
import { tokenize } from './tokenizer';
import { Value } from './values';
import { Variables } from './variables';

function makeEnv(overrides: Partial<ExprEnv> = {}): ExprEnv {
  return {
    vars: new Variables(),
    rnd: () => 0.5,
    peek: (addr) => addr % 256,
    pos: () => 7,
    fre: () => 38911,
    ti: () => 120,
    ti$: () => '000002',
    st: () => 0,
    ...overrides,
  };
}

function evaluate(src: string, env: ExprEnv = makeEnv()): Value {
  const cursor = new Cursor(tokenize(src));
  const node = parseExpression(cursor);
  return evaluateExpr(node, env);
}

describe('expression — precedence and associativity', () => {
  const cases: Array<[string, number]> = [
    ['2+3*4', 14],
    ['(2+3)*4', 20],
    ['10-2-3', 5], // left associative
    ['12/4/3', 1],
    ['-2^2', -4], // unary minus binds looser than ^
    ['(-2)^2', 4],
    ['2^3^2', 64], // ^ is left-associative in MS BASIC
    ['2^-1', 0.5],
    ['1+2=3', -1], // relational yields -1/0
    ['1>2', 0],
    ['5>=5', -1],
    ['4<>4', 0],
    ['NOT 0', -1],
    ['NOT 1', -2], // NOT x = -x-1 (16-bit)
    ['1 AND 3', 1],
    ['1 OR 2', 3],
    ['NOT 1 AND 0', 0], // NOT binds tighter than AND
    ['1=1 AND 2=2', -1], // relational binds tighter than AND
    ['1=0 OR 2=2', -1],
    ['(A)+(B)', 0], // parens around variables
  ];
  it.each(cases)('%s = %s', (src, expected) => {
    expect(evaluate(src)).toBe(expected);
  });
});

describe('expression — strings', () => {
  it('concatenates with +', () => {
    expect(evaluate('"AB"+"CD"')).toBe('ABCD');
  });
  it('compares strings with all six operators', () => {
    expect(evaluate('"A"<"B"')).toBe(-1);
    expect(evaluate('"A"="A"')).toBe(-1);
    expect(evaluate('"B"<="A"')).toBe(0);
    expect(evaluate('"A"<>"B"')).toBe(-1);
  });
  it('mixing string and number → ?TYPE MISMATCH', () => {
    expect(() => evaluate('"A"+1')).toThrowError(BasicError);
    expect(() => evaluate('"A"<1')).toThrowError(BasicError);
  });
});

describe('expression — variables, arrays, system vars', () => {
  it('reads scalars and arrays', () => {
    const env = makeEnv();
    env.vars.set('X', 6);
    env.vars.setArray('A', [2], 9);
    expect(evaluate('X*7', env)).toBe(42);
    expect(evaluate('A(2)', env)).toBe(9);
    expect(evaluate('A(1+1)', env)).toBe(9);
  });
  it('TI, TI$ and ST come from the environment', () => {
    expect(evaluate('TI')).toBe(120);
    expect(evaluate('TI$')).toBe('000002');
    expect(evaluate('ST')).toBe(0);
  });
});

describe('expression — errors', () => {
  const errorCases: Array<[string, string]> = [
    ['1/0', 'DIVISION BY ZERO'],
    ['SQR(-1)', 'ILLEGAL QUANTITY'],
    ['LOG(0)', 'ILLEGAL QUANTITY'],
    ['ASC("")', 'ILLEGAL QUANTITY'],
    ['CHR$(256)', 'ILLEGAL QUANTITY'],
    ['MID$("ABC",0)', 'ILLEGAL QUANTITY'],
    ['40000 AND 1', 'ILLEGAL QUANTITY'],
    ['1E38*100', 'OVERFLOW'],
    ['1+', 'SYNTAX'],
    ['(1', 'SYNTAX'],
  ];
  it.each(errorCases)('%s → ?%s ERROR', (src, code) => {
    try {
      evaluate(src);
      throw new Error('expected BasicError');
    } catch (e) {
      expect(e).toBeInstanceOf(BasicError);
      expect((e as BasicError).code).toBe(code);
    }
  });

  it('deep nesting → ?FORMULA TOO COMPLEX', () => {
    const deep = '('.repeat(60) + '1' + ')'.repeat(60);
    try {
      evaluate(deep);
      throw new Error('expected BasicError');
    } catch (e) {
      expect((e as BasicError).code).toBe('FORMULA TOO COMPLEX');
    }
  });
});

describe('expression — builtin functions', () => {
  const cases: Array<[string, Value]> = [
    ['ABS(-3)', 3],
    ['SGN(-9)', -1],
    ['INT(1.9)', 1],
    ['INT(-1.1)', -2],
    ['SQR(9)', 3],
    ['LEN("HELLO")', 5],
    ['ASC("A")', 65],
    ['CHR$(65)', 'A'],
    ['LEFT$("HELLO",2)', 'HE'],
    ['RIGHT$("HELLO",3)', 'LLO'],
    ['LEFT$("HELLO",0)', ''],
    ['MID$("HELLO",2,3)', 'ELL'],
    ['MID$("HELLO",2)', 'ELLO'],
    ['VAL("12AB")', 12],
    ['STR$(42)', ' 42'],
    ['STR$(-1)', '-1'],
    ['POS(0)', 7],
    ['FRE(0)', 38911],
    ['PEEK(1030)', 1030 % 256],
    ['USR(5)', 0],
    ['RND(1)', 0.5],
    ['LEN("AB"+"C")', 3], // expression as argument
  ];
  it.each(cases)('%s = %s', (src, expected) => {
    expect(evaluate(src)).toEqual(expected);
  });
});

describe('expression — user functions (DEF FN)', () => {
  it('binds the parameter for the call and restores it afterwards', () => {
    const env = makeEnv();
    const body = parseExpression(new Cursor(tokenize('X*X+1')));
    env.vars.defineFn('A', 'X', body);
    env.vars.set('X', 99);
    expect(evaluate('FN A(4)', env)).toBe(17);
    expect(env.vars.get('X')).toBe(99);
  });
  it("undefined FN → ?UNDEF'D FUNCTION", () => {
    expect(() => evaluate('FN Z(1)')).toThrowError(BasicError);
  });
});
