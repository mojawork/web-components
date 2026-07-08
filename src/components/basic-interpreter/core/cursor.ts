import { basicError } from './errors';
import { Keyword, Token } from './tokenizer';

/** A shared read cursor over a token stream for the expression and statement parsers. */
export class Cursor {
  constructor(
    public readonly tokens: Token[],
    public i = 0,
    public line?: number,
  ) {}

  peek(offset = 0): Token | undefined {
    return this.tokens[this.i + offset];
  }

  next(): Token | undefined {
    return this.tokens[this.i++];
  }

  atEnd(): boolean {
    return this.i >= this.tokens.length;
  }

  isOp(op: string, offset = 0): boolean {
    const t = this.peek(offset);
    return t?.kind === 'op' && t.op === op;
  }

  isKeyword(word: Keyword, offset = 0): boolean {
    const t = this.peek(offset);
    return t?.kind === 'keyword' && t.word === word;
  }

  /** Consume the operator if it is next; returns whether it was consumed. */
  matchOp(op: string): boolean {
    if (this.isOp(op)) {
      this.i++;
      return true;
    }
    return false;
  }

  matchKeyword(word: Keyword): boolean {
    if (this.isKeyword(word)) {
      this.i++;
      return true;
    }
    return false;
  }

  expectOp(op: string): void {
    if (!this.matchOp(op)) throw basicError('SYNTAX', this.line);
  }
}
