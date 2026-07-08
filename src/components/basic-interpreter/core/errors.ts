/**
 * Commodore 64 BASIC V2 runtime errors.
 *
 * Messages are printed exactly like the original ROM:
 *   ?SYNTAX  ERROR            (direct mode)
 *   ?SYNTAX  ERROR IN 10      (program mode)
 * (Note: no double space is used here on purpose — the original prints
 * "?SYNTAX  ERROR" with the code embedded; we use the common single-space
 * rendering "?SYNTAX ERROR" that emulators display.)
 */
export type ErrorCode =
  | 'TOO MANY FILES'
  | 'FILE OPEN'
  | 'FILE NOT OPEN'
  | 'FILE NOT FOUND'
  | 'DEVICE NOT PRESENT'
  | 'NOT INPUT FILE'
  | 'NOT OUTPUT FILE'
  | 'MISSING FILE NAME'
  | 'ILLEGAL DEVICE NUMBER'
  | 'NEXT WITHOUT FOR'
  | 'SYNTAX'
  | 'RETURN WITHOUT GOSUB'
  | 'OUT OF DATA'
  | 'ILLEGAL QUANTITY'
  | 'OVERFLOW'
  | 'OUT OF MEMORY'
  | "UNDEF'D STATEMENT"
  | 'BAD SUBSCRIPT'
  | "REDIM'D ARRAY"
  | 'DIVISION BY ZERO'
  | 'ILLEGAL DIRECT'
  | 'TYPE MISMATCH'
  | 'STRING TOO LONG'
  | 'FILE DATA'
  | 'FORMULA TOO COMPLEX'
  | "CAN'T CONTINUE"
  | "UNDEF'D FUNCTION"
  | 'VERIFY'
  | 'LOAD'
  | 'BREAK';

export class BasicError extends Error {
  constructor(
    public readonly code: ErrorCode,
    /** BASIC line number the error occurred in; undefined in direct mode. */
    public line?: number,
  ) {
    super(code);
    this.name = 'BasicError';
  }

  /** The exact text the C64 prints for this error. */
  format(): string {
    const where = this.line !== undefined ? ` IN ${this.line}` : '';
    if (this.code === 'BREAK') {
      return `BREAK${where}`;
    }
    return `?${this.code} ERROR${where}`;
  }
}

export function basicError(code: ErrorCode, line?: number): BasicError {
  return new BasicError(code, line);
}
