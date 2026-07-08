import { describe, it, expect } from '@stencil/vitest';

import { formatC64Number, parseC64Number, toInt16, toByte, varTypeOf } from './values';
import { BasicError } from './errors';

describe('formatC64Number', () => {
  const cases: Array<[number, string]> = [
    [0, ' 0'],
    [1, ' 1'],
    [-1, '-1'],
    [42, ' 42'],
    [0.5, ' .5'],
    [-0.5, '-.5'],
    [3.14159265, ' 3.14159265'],
    [2.5, ' 2.5'],
    [100, ' 100'],
    [999999999, ' 999999999'],
    [1e9, ' 1E+09'],
    [-1e9, '-1E+09'],
    [0.01, ' .01'],
    [0.005, ' 5E-03'],
    [1.5e-3, ' 1.5E-03'],
    [1.23456789e12, ' 1.23456789E+12'],
    [123456789.5, ' 123456790'], // 9 significant digits, rounded
    [1 / 3, ' .333333333'],
  ];
  it.each(cases)('formats %s as "%s"', (input, expected) => {
    expect(formatC64Number(input)).toBe(expected);
  });
});

describe('parseC64Number (VAL)', () => {
  const cases: Array<[string, number]> = [
    ['42', 42],
    ['  42', 42],
    ['-3.5', -3.5],
    ['+7', 7],
    ['.5', 0.5],
    ['12AB', 12],
    ['1E3', 1000],
    ['1E-2', 0.01],
    ['ABC', 0],
    ['', 0],
    ['-', 0],
    ['3.14.15', 3.14],
  ];
  it.each(cases)('VAL("%s") = %s', (input, expected) => {
    expect(parseC64Number(input)).toBeCloseTo(expected, 10);
  });
});

describe('integer conversion', () => {
  it('floors like INT()', () => {
    expect(toInt16(1.9)).toBe(1);
    expect(toInt16(-1.1)).toBe(-2);
  });
  it('throws ?ILLEGAL QUANTITY outside int16 range', () => {
    expect(() => toInt16(32768)).toThrowError(BasicError);
    expect(() => toInt16(-32769)).toThrowError(BasicError);
    expect(() => toByte(-1)).toThrowError(BasicError);
    expect(() => toByte(256)).toThrowError(BasicError);
  });
});

describe('varTypeOf', () => {
  it('derives the type from the suffix', () => {
    expect(varTypeOf('A')).toBe('float');
    expect(varTypeOf('A%')).toBe('int');
    expect(varTypeOf('A$')).toBe('string');
  });
});
