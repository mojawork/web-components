import { describe, it, expect } from '@stencil/vitest';

import { tokenize, Token } from './tokenizer';

function kinds(tokens: Token[]): string[] {
  return tokens.map((t) => {
    switch (t.kind) {
      case 'keyword':
        return t.word;
      case 'number':
        return `#${t.value}`;
      case 'string':
        return `"${t.value}"`;
      case 'ident':
        return `$${t.name}`;
      case 'op':
        return t.op;
      case 'raw':
        return `raw(${t.text})`;
    }
  });
}

describe('tokenize — crunching', () => {
  it('crunches keywords without whitespace (FORI=1TO10)', () => {
    expect(kinds(tokenize('FORI=1TO10'))).toEqual(['FOR', '$I', '=', '#1', 'TO', '#10']);
  });

  it('crunches IFA>5THEN90', () => {
    expect(kinds(tokenize('IFA>5THEN90'))).toEqual(['IF', '$A', '>', '#5', 'THEN', '#90']);
  });

  it('treats ? as PRINT', () => {
    expect(kinds(tokenize('?"HI"'))).toEqual(['PRINT', '"HI"']);
  });

  it('is case-insensitive', () => {
    expect(kinds(tokenize('print a'))).toEqual(['PRINT', '$A']);
  });

  it('keywords eat identifiers (TOTAL = TO + TAL) — authentic', () => {
    expect(kinds(tokenize('TOTAL'))).toEqual(['TO', '$TAL']);
  });

  it('matches INPUT# before INPUT and supports GO TO', () => {
    expect(kinds(tokenize('INPUT#1,A'))).toEqual(['INPUT#', '#1', ',', '$A']);
    expect(kinds(tokenize('GO TO 100'))).toEqual(['GO', 'TO', '#100']);
  });

  it('recognizes %/$ variable suffixes', () => {
    expect(kinds(tokenize('A%=1:B$="X"'))).toEqual(['$A%', '=', '#1', ':', '$B$', '=', '"X"']);
  });
});

describe('tokenize — literals', () => {
  it('parses numbers incl. decimals and exponents', () => {
    expect(kinds(tokenize('1 2.5 .5 1E3 1.5E-2'))).toEqual(['#1', '#2.5', '#0.5', '#1000', '#0.015']);
  });

  it('keeps keywords raw inside strings', () => {
    expect(kinds(tokenize('PRINT "FOR NEXT"'))).toEqual(['PRINT', '"FOR NEXT"']);
  });

  it('tolerates an unterminated string (runs to end of line)', () => {
    expect(kinds(tokenize('PRINT "HELLO'))).toEqual(['PRINT', '"HELLO"']);
  });

  it('decodes {CLR}-style PETSCII escapes', () => {
    const tokens = tokenize('PRINT "{CLR}HI{WHT}"');
    expect(tokens[1]).toMatchObject({ kind: 'string', value: String.fromCharCode(147) + 'HI' + String.fromCharCode(5) });
  });

  it('parses relational operator pairs incl. C64 variants', () => {
    expect(kinds(tokenize('A<=B'))).toEqual(['$A', '<=', '$B']);
    expect(kinds(tokenize('A=>B'))).toEqual(['$A', '>=', '$B']);
    expect(kinds(tokenize('A><B'))).toEqual(['$A', '<>', '$B']);
  });
});

describe('tokenize — REM and DATA', () => {
  it('REM swallows the rest of the line raw', () => {
    expect(kinds(tokenize('REM FOR PRINT "X":GOTO 10'))).toEqual(['REM', 'raw( FOR PRINT "X":GOTO 10)']);
  });

  it('DATA consumes raw until an unquoted colon', () => {
    expect(kinds(tokenize('DATA 1, TWO, "A:B" : PRINT'))).toEqual(['DATA', 'raw( 1, TWO, "A:B" )', ':', 'PRINT']);
  });
});
