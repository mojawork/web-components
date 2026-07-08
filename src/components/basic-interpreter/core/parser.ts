import { Cursor } from './cursor';
import { basicError } from './errors';
import { ExprNode, parseExpression } from './expression';
import { Token } from './tokenizer';

/** An assignable reference: scalar variable or array element. */
export interface Assignable {
  name: string;
  indices?: ExprNode[];
}

export type PrintItem =
  | { kind: 'expr'; expr: ExprNode }
  | { kind: 'tab'; expr: ExprNode }
  | { kind: 'spc'; expr: ExprNode }
  | { kind: 'comma' }
  | { kind: 'semicolon' };

export type Statement =
  | { kind: 'end' }
  | { kind: 'stop' }
  | { kind: 'cont' }
  | { kind: 'new' }
  | { kind: 'clr' }
  | { kind: 'return' }
  | { kind: 'restore' }
  | { kind: 'rem' }
  | { kind: 'run'; line?: number }
  | { kind: 'list'; from?: number; to?: number }
  | { kind: 'goto'; target: number }
  | { kind: 'gosub'; target: number }
  | { kind: 'on'; mode: 'goto' | 'gosub'; expr: ExprNode; targets: number[] }
  | { kind: 'let'; target: Assignable; value: ExprNode }
  | { kind: 'setti'; value: ExprNode }
  | { kind: 'if'; cond: ExprNode; thenLine?: number; thenStmts?: Statement[] }
  | { kind: 'for'; varName: string; from: ExprNode; to: ExprNode; step?: ExprNode }
  | { kind: 'next'; vars: string[] }
  | { kind: 'print'; items: PrintItem[] }
  | { kind: 'input'; prompt?: string; targets: Assignable[] }
  | { kind: 'get'; target: Assignable }
  | { kind: 'dim'; decls: Array<{ name: string; dims: ExprNode[] }> }
  | { kind: 'data'; items: Array<string | number> }
  | { kind: 'read'; targets: Assignable[] }
  | { kind: 'deffn'; name: string; param: string; body: ExprNode }
  | { kind: 'poke'; addr: ExprNode; value: ExprNode }
  | { kind: 'wait'; addr: ExprNode; mask: ExprNode; invert?: ExprNode }
  | { kind: 'sys'; addr: ExprNode }
  | { kind: 'load'; name?: ExprNode }
  | { kind: 'save'; name?: ExprNode }
  | { kind: 'verify'; name?: ExprNode }
  | { kind: 'device'; word: 'OPEN' | 'CLOSE' | 'PRINT#' | 'INPUT#' | 'CMD' };

/** Parse one full (already tokenized) line into its colon-separated statements. */
export function parseStatements(tokens: Token[], line?: number): Statement[] {
  const c = new Cursor(tokens, 0, line);
  return parseUntilEnd(c);
}

function parseUntilEnd(c: Cursor): Statement[] {
  const stmts: Statement[] = [];
  for (;;) {
    while (c.matchOp(':')) {
      /* empty statements are fine */
    }
    if (c.atEnd()) return stmts;
    stmts.push(parseStatement(c));
    if (c.atEnd()) return stmts;
    if (!c.matchOp(':')) throw basicError('SYNTAX', c.line);
  }
}

function expectLineNumber(c: Cursor): number {
  const t = c.peek();
  if (t?.kind !== 'number' || !Number.isInteger(t.value) || t.value < 0 || t.value > 63999) {
    throw basicError('SYNTAX', c.line);
  }
  c.next();
  return t.value;
}

function parseAssignable(c: Cursor): Assignable {
  const t = c.peek();
  if (t?.kind !== 'ident') throw basicError('SYNTAX', c.line);
  c.next();
  if (c.matchOp('(')) {
    const indices = [parseExpression(c)];
    while (c.matchOp(',')) indices.push(parseExpression(c));
    c.expectOp(')');
    return { name: t.name, indices };
  }
  return { name: t.name };
}

function parseStatement(c: Cursor): Statement {
  const t = c.peek();
  if (!t) throw basicError('SYNTAX', c.line);

  if (t.kind === 'keyword') {
    c.next();
    switch (t.word) {
      case 'END':
        return { kind: 'end' };
      case 'STOP':
        return { kind: 'stop' };
      case 'CONT':
        return { kind: 'cont' };
      case 'NEW':
        return { kind: 'new' };
      case 'CLR':
        return { kind: 'clr' };
      case 'RETURN':
        return { kind: 'return' };
      case 'RESTORE':
        return { kind: 'restore' };
      case 'REM':
        c.next(); // swallow the raw tail
        return { kind: 'rem' };
      case 'RUN': {
        const next = c.peek();
        if (next?.kind === 'number') {
          c.next();
          return { kind: 'run', line: next.value };
        }
        return { kind: 'run' };
      }
      case 'LIST':
        return parseList(c);
      case 'GOTO':
        return { kind: 'goto', target: expectLineNumber(c) };
      case 'GO': {
        if (!c.matchKeyword('TO')) throw basicError('SYNTAX', c.line);
        return { kind: 'goto', target: expectLineNumber(c) };
      }
      case 'GOSUB':
        return { kind: 'gosub', target: expectLineNumber(c) };
      case 'ON': {
        const expr = parseExpression(c);
        let mode: 'goto' | 'gosub';
        if (c.matchKeyword('GOTO')) mode = 'goto';
        else if (c.matchKeyword('GOSUB')) mode = 'gosub';
        else throw basicError('SYNTAX', c.line);
        const targets = [expectLineNumber(c)];
        while (c.matchOp(',')) targets.push(expectLineNumber(c));
        return { kind: 'on', mode, expr, targets };
      }
      case 'LET':
        return parseAssignment(c);
      case 'IF':
        return parseIf(c);
      case 'FOR': {
        const varToken = c.peek();
        if (varToken?.kind !== 'ident' || varToken.name.endsWith('$') || varToken.name.endsWith('%')) {
          throw basicError('SYNTAX', c.line); // FOR needs a float variable
        }
        c.next();
        c.expectOp('=');
        const from = parseExpression(c);
        if (!c.matchKeyword('TO')) throw basicError('SYNTAX', c.line);
        const to = parseExpression(c);
        const step = c.matchKeyword('STEP') ? parseExpression(c) : undefined;
        return { kind: 'for', varName: varToken.name, from, to, step };
      }
      case 'NEXT': {
        const vars: string[] = [];
        let vt = c.peek();
        while (vt?.kind === 'ident') {
          vars.push(vt.name);
          c.next();
          if (!c.matchOp(',')) break;
          vt = c.peek();
        }
        return { kind: 'next', vars };
      }
      case 'PRINT':
        return parsePrint(c);
      case 'INPUT':
        return parseInput(c);
      case 'GET':
        return { kind: 'get', target: parseAssignable(c) };
      case 'DIM': {
        const decls: Array<{ name: string; dims: ExprNode[] }> = [];
        for (;;) {
          const nameToken = c.peek();
          if (nameToken?.kind !== 'ident') throw basicError('SYNTAX', c.line);
          c.next();
          c.expectOp('(');
          const dims = [parseExpression(c)];
          while (c.matchOp(',')) dims.push(parseExpression(c));
          c.expectOp(')');
          decls.push({ name: nameToken.name, dims });
          if (!c.matchOp(',')) break;
        }
        return { kind: 'dim', decls };
      }
      case 'DATA': {
        const raw = c.peek();
        if (raw?.kind !== 'raw') throw basicError('SYNTAX', c.line);
        c.next();
        return { kind: 'data', items: parseDataItems(raw.text) };
      }
      case 'READ': {
        const targets = [parseAssignable(c)];
        while (c.matchOp(',')) targets.push(parseAssignable(c));
        return { kind: 'read', targets };
      }
      case 'DEF': {
        if (!c.matchKeyword('FN')) throw basicError('SYNTAX', c.line);
        const nameToken = c.peek();
        if (nameToken?.kind !== 'ident') throw basicError('SYNTAX', c.line);
        c.next();
        c.expectOp('(');
        const paramToken = c.peek();
        if (paramToken?.kind !== 'ident') throw basicError('SYNTAX', c.line);
        c.next();
        c.expectOp(')');
        c.expectOp('=');
        return { kind: 'deffn', name: nameToken.name, param: paramToken.name, body: parseExpression(c) };
      }
      case 'POKE': {
        const addr = parseExpression(c);
        c.expectOp(',');
        return { kind: 'poke', addr, value: parseExpression(c) };
      }
      case 'WAIT': {
        const addr = parseExpression(c);
        c.expectOp(',');
        const mask = parseExpression(c);
        const invert = c.matchOp(',') ? parseExpression(c) : undefined;
        return { kind: 'wait', addr, mask, invert };
      }
      case 'SYS':
        return { kind: 'sys', addr: parseExpression(c) };
      case 'LOAD':
      case 'SAVE':
      case 'VERIFY': {
        let name: ExprNode | undefined;
        if (!c.atEnd() && !c.isOp(':')) {
          name = parseExpression(c);
          // Device/secondary numbers are parsed and ignored (tape emulation).
          while (c.matchOp(',')) parseExpression(c);
        }
        if (t.word === 'LOAD') return { kind: 'load', name };
        if (t.word === 'SAVE') return { kind: 'save', name };
        return { kind: 'verify', name };
      }
      case 'OPEN':
      case 'CLOSE':
      case 'CMD':
      case 'PRINT#':
      case 'INPUT#': {
        // Parse the argument list loosely; devices raise at runtime.
        while (!c.atEnd() && !c.isOp(':')) c.next();
        return { kind: 'device', word: t.word };
      }
      default:
        throw basicError('SYNTAX', c.line);
    }
  }

  // Implicit LET: X = expr / A$(I) = expr — also TI$ = value.
  if (t.kind === 'ident') {
    if (t.name === 'TI$' && c.isOp('=', 1)) {
      c.next();
      c.next();
      return { kind: 'setti', value: parseExpression(c) };
    }
    return parseAssignment(c);
  }

  throw basicError('SYNTAX', c.line);
}

function parseAssignment(c: Cursor): Statement {
  const target = parseAssignable(c);
  c.expectOp('=');
  return { kind: 'let', target, value: parseExpression(c) };
}

function parseInput(c: Cursor): Statement {
  let prompt: string | undefined;
  const first = c.peek();
  if (first?.kind === 'string') {
    c.next();
    prompt = first.value;
    if (!c.matchOp(';')) throw basicError('SYNTAX', c.line);
  }
  const targets = [parseAssignable(c)];
  while (c.matchOp(',')) targets.push(parseAssignable(c));
  return { kind: 'input', prompt, targets };
}

function parseIf(c: Cursor): Statement {
  const cond = parseExpression(c);
  if (c.matchKeyword('GOTO')) {
    return { kind: 'if', cond, thenLine: expectLineNumber(c) };
  }
  if (!c.matchKeyword('THEN')) throw basicError('SYNTAX', c.line);
  const next = c.peek();
  if (next?.kind === 'number') {
    c.next();
    return { kind: 'if', cond, thenLine: next.value };
  }
  // THEN <statements>: the rest of the LINE belongs to the IF (authentic).
  return { kind: 'if', cond, thenStmts: parseUntilEnd(c) };
}

function parseList(c: Cursor): Statement {
  let from: number | undefined;
  let to: number | undefined;
  const first = c.peek();
  if (first?.kind === 'number') {
    c.next();
    from = first.value;
    to = first.value;
  }
  if (c.matchOp('-')) {
    to = undefined;
    const second = c.peek();
    if (second?.kind === 'number') {
      c.next();
      to = second.value;
    }
  }
  return { kind: 'list', from, to };
}

function parsePrint(c: Cursor): Statement {
  const items: PrintItem[] = [];
  for (;;) {
    if (c.atEnd() || c.isOp(':')) return { kind: 'print', items };
    if (c.matchOp(',')) {
      items.push({ kind: 'comma' });
      continue;
    }
    if (c.matchOp(';')) {
      items.push({ kind: 'semicolon' });
      continue;
    }
    if (c.matchKeyword('TAB(')) {
      items.push({ kind: 'tab', expr: parseExpression(c) });
      c.expectOp(')');
      continue;
    }
    if (c.matchKeyword('SPC(')) {
      items.push({ kind: 'spc', expr: parseExpression(c) });
      c.expectOp(')');
      continue;
    }
    items.push({ kind: 'expr', expr: parseExpression(c) });
  }
}

/** Split a raw DATA segment into items: quoted strings or trimmed literals. */
export function parseDataItems(raw: string): Array<string | number> {
  const items: Array<string | number> = [];
  let i = 0;
  const n = raw.length;
  while (i <= n) {
    // One item: optional spaces, then quoted string or bare text up to a comma.
    while (raw[i] === ' ') i++;
    if (raw[i] === '"') {
      const close = raw.indexOf('"', i + 1);
      const end = close === -1 ? n : close;
      items.push(raw.slice(i + 1, end));
      i = end + 1;
      while (raw[i] === ' ') i++;
    } else {
      let j = i;
      while (j < n && raw[j] !== ',') j++;
      const text = raw.slice(i, j).trim();
      const asNum = text !== '' && /^[+-]?(\d+(\.\d*)?|\.\d+)(E[+-]?\d+)?$/i.test(text) ? Number(text) : undefined;
      items.push(asNum !== undefined ? asNum : text);
      i = j;
    }
    if (i >= n) break;
    if (raw[i] === ',') {
      i++;
      if (i >= n) items.push(''); // trailing comma yields an empty item
      continue;
    }
    break;
  }
  // "DATA" with completely empty tail still yields one empty item on the C64;
  // we skip that nuance when the segment is blank.
  return items.length === 1 && items[0] === '' && raw.trim() === '' ? [] : items;
}
