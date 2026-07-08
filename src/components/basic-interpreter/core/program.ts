import { BasicError, basicError } from './errors';
import { parseStatements, Statement } from './parser';
import { Token, tokenize } from './tokenizer';

export interface ProgramLine {
  num: number;
  /** Original text after the line number — LIST echoes this (documented simplification). */
  source: string;
  tokens: Token[];
  /** Parsed lazily on first execution and cached; syntax errors surface at RUN. */
  stmts?: Statement[];
}

/** The BASIC program: a sorted line store. */
export class Program {
  private lines = new Map<number, ProgramLine>();
  private sorted: number[] | null = [];
  /** Bumped on every edit — CONT refuses to resume across edits. */
  version = 0;

  get size(): number {
    return this.lines.size;
  }

  order(): number[] {
    if (!this.sorted) this.sorted = [...this.lines.keys()].sort((a, b) => a - b);
    return this.sorted;
  }

  /** Enter or replace a line; an empty body deletes it. */
  enterLine(num: number, body: string): void {
    this.version++;
    this.sorted = null;
    if (body.trim() === '') {
      this.lines.delete(num);
      return;
    }
    this.lines.set(num, { num, source: body.trim(), tokens: tokenize(body) });
  }

  has(num: number): boolean {
    return this.lines.has(num);
  }

  get(num: number): ProgramLine | undefined {
    return this.lines.get(num);
  }

  /** Parsed statements of a line (cached); throws ?SYNTAX ERROR IN <num>. */
  statementsOf(num: number): Statement[] {
    const line = this.lines.get(num);
    if (!line) throw basicError("UNDEF'D STATEMENT");
    if (!line.stmts) {
      try {
        line.stmts = parseStatements(line.tokens, num);
      } catch (e) {
        if (e instanceof BasicError && e.line === undefined) e.line = num;
        throw e;
      }
    }
    return line.stmts;
  }

  firstLine(): number | undefined {
    return this.order()[0];
  }

  /** The next line strictly after `num` (for sequential execution). */
  lineAfter(num: number): number | undefined {
    const order = this.order();
    for (const n of order) if (n > num) return n;
    return undefined;
  }

  /** GOTO/GOSUB/RUN target: the line itself. */
  resolve(target: number, line?: number): number {
    if (!this.lines.has(target)) throw basicError("UNDEF'D STATEMENT", line);
    return target;
  }

  list(from?: number, to?: number): string[] {
    const lo = from ?? -Infinity;
    const hi = to ?? Infinity;
    return this.order()
      .filter((n) => n >= lo && n <= hi)
      .map((n) => `${n} ${this.lines.get(n)!.source}`);
  }

  /** Full program text (SAVE, VERIFY, hot-reload comparison). */
  text(): string {
    return this.list().join('\n');
  }

  clear(): void {
    this.version++;
    this.lines.clear();
    this.sorted = [];
  }
}
