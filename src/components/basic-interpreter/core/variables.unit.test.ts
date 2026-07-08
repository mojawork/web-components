import { describe, it, expect } from '@stencil/vitest';

import { Variables } from './variables';
import { BasicError } from './errors';

describe('Variables — scalars', () => {
  it('defaults to 0 / empty string', () => {
    const v = new Variables();
    expect(v.get('A')).toBe(0);
    expect(v.get('A$')).toBe('');
  });

  it('only the first two characters are significant (VALUE ≡ VA)', () => {
    const v = new Variables();
    v.set('VALUE', 7);
    expect(v.get('VA')).toBe(7);
  });

  it('A, A% and A$ are distinct variables', () => {
    const v = new Variables();
    v.set('A', 1.5);
    v.set('A%', 2);
    v.set('A$', 'X');
    expect(v.get('A')).toBe(1.5);
    expect(v.get('A%')).toBe(2);
    expect(v.get('A$')).toBe('X');
  });

  it('integer variables floor and range-check', () => {
    const v = new Variables();
    v.set('A%', 1.9);
    expect(v.get('A%')).toBe(1);
    expect(() => v.set('A%', 40000)).toThrowError(BasicError);
  });

  it('type mismatch on wrong value type', () => {
    const v = new Variables();
    expect(() => v.set('A', 'X')).toThrowError(BasicError);
    expect(() => v.set('A$', 1)).toThrowError(BasicError);
  });

  it('string longer than 255 chars → ?STRING TOO LONG', () => {
    const v = new Variables();
    expect(() => v.set('A$', 'X'.repeat(256))).toThrowError(BasicError);
  });
});

describe('Variables — arrays', () => {
  it('auto-DIMs to 11 slots per dimension on first access', () => {
    const v = new Variables();
    expect(v.getArray('A', [10])).toBe(0);
    expect(() => v.getArray('A', [11])).toThrowError(BasicError); // ?BAD SUBSCRIPT
  });

  it('scalars and arrays share a name without conflict', () => {
    const v = new Variables();
    v.set('A', 5);
    v.setArray('A', [3], 9);
    expect(v.get('A')).toBe(5);
    expect(v.getArray('A', [3])).toBe(9);
  });

  it('multi-dimensional DIM with row-major addressing', () => {
    const v = new Variables();
    v.dim('M', [2, 3]);
    v.setArray('M', [2, 3], 42);
    expect(v.getArray('M', [2, 3])).toBe(42);
    expect(v.getArray('M', [0, 0])).toBe(0);
    expect(() => v.getArray('M', [3, 0])).toThrowError(BasicError);
    expect(() => v.getArray('M', [1])).toThrowError(BasicError); // wrong arity
  });

  it("re-DIM → ?REDIM'D ARRAY (also after auto-DIM)", () => {
    const v = new Variables();
    v.dim('A', [5]);
    expect(() => v.dim('A', [5])).toThrowError(BasicError);
    v.getArray('B', [0]);
    expect(() => v.dim('B', [20])).toThrowError(BasicError);
  });

  it('negative subscript → ?ILLEGAL QUANTITY', () => {
    const v = new Variables();
    expect(() => v.getArray('A', [-1])).toThrowError(BasicError);
  });

  it('CLR wipes everything', () => {
    const v = new Variables();
    v.set('A', 1);
    v.dim('B', [3]);
    v.clear();
    expect(v.get('A')).toBe(0);
    v.dim('B', [3]); // no REDIM'D error after CLR
  });
});
