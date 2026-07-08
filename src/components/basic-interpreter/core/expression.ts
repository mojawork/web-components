import { Cursor } from './cursor';
import { basicError } from './errors';
import { Keyword } from './tokenizer';
import { Value, asNumber, asString, toInt16, checkOverflow } from './values';
import { Variables } from './variables';
import { callBuiltin, BUILTIN_FUNCTIONS } from './functions';

/**
 * Expression parser (precedence climbing) and evaluator with authentic
 * C64 BASIC V2 semantics:
 *   OR < AND < NOT < relational < + - < * / < unary - < ^
 * (-2^2 = -4, 2^3^2 = 64 i.e. ^ is left-associative), relational operators
 * yield -1/0, AND/OR/NOT are 16-bit integer operations, '+' concatenates
 * strings, and all six comparisons work on strings.
 */

export type ExprNode =
  | { kind: 'num'; value: number }
  | { kind: 'str'; value: string }
  | { kind: 'var'; name: string }
  | { kind: 'arr'; name: string; indices: ExprNode[] }
  | { kind: 'unary'; op: '-' | 'NOT'; operand: ExprNode }
  | { kind: 'binary'; op: string; left: ExprNode; right: ExprNode }
  | { kind: 'builtin'; fn: Keyword; args: ExprNode[] }
  | { kind: 'userfn'; name: string; arg: ExprNode };

/** Everything the evaluator needs from the runtime (injectable for tests). */
export interface ExprEnv {
  vars: Variables;
  rnd(arg: number): number;
  peek(addr: number): number;
  /** Cursor column for POS(). */
  pos(): number;
  fre(): number;
  ti(): number;
  ti$(): string;
  st(): number;
  line?: number;
}

const MAX_DEPTH = 40; // parser recursion cap → ?FORMULA TOO COMPLEX

export function parseExpression(c: Cursor, depth = 0): ExprNode {
  return parseOr(c, depth);
}

function guard(c: Cursor, depth: number): void {
  if (depth > MAX_DEPTH) throw basicError('FORMULA TOO COMPLEX', c.line);
}

function parseOr(c: Cursor, depth: number): ExprNode {
  guard(c, depth);
  let left = parseAnd(c, depth + 1);
  while (c.matchKeyword('OR')) {
    left = { kind: 'binary', op: 'OR', left, right: parseAnd(c, depth + 1) };
  }
  return left;
}

function parseAnd(c: Cursor, depth: number): ExprNode {
  let left = parseNot(c, depth + 1);
  while (c.matchKeyword('AND')) {
    left = { kind: 'binary', op: 'AND', left, right: parseNot(c, depth + 1) };
  }
  return left;
}

function parseNot(c: Cursor, depth: number): ExprNode {
  guard(c, depth);
  if (c.matchKeyword('NOT')) {
    return { kind: 'unary', op: 'NOT', operand: parseNot(c, depth + 1) };
  }
  return parseRelational(c, depth + 1);
}

function parseRelational(c: Cursor, depth: number): ExprNode {
  let left = parseAdditive(c, depth + 1);
  for (;;) {
    const t = c.peek();
    if (t?.kind === 'op' && ['=', '<', '>', '<=', '>=', '<>'].includes(t.op)) {
      c.next();
      left = { kind: 'binary', op: t.op, left, right: parseAdditive(c, depth + 1) };
    } else {
      return left;
    }
  }
}

function parseAdditive(c: Cursor, depth: number): ExprNode {
  let left = parseMultiplicative(c, depth + 1);
  for (;;) {
    if (c.matchOp('+')) left = { kind: 'binary', op: '+', left, right: parseMultiplicative(c, depth + 1) };
    else if (c.matchOp('-')) left = { kind: 'binary', op: '-', left, right: parseMultiplicative(c, depth + 1) };
    else return left;
  }
}

function parseMultiplicative(c: Cursor, depth: number): ExprNode {
  let left = parseUnary(c, depth + 1);
  for (;;) {
    if (c.matchOp('*')) left = { kind: 'binary', op: '*', left, right: parseUnary(c, depth + 1) };
    else if (c.matchOp('/')) left = { kind: 'binary', op: '/', left, right: parseUnary(c, depth + 1) };
    else return left;
  }
}

function parseUnary(c: Cursor, depth: number): ExprNode {
  guard(c, depth);
  if (c.matchOp('-')) return { kind: 'unary', op: '-', operand: parseUnary(c, depth + 1) };
  if (c.matchOp('+')) return parseUnary(c, depth + 1);
  return parsePower(c, depth + 1);
}

function parsePower(c: Cursor, depth: number): ExprNode {
  let left = parsePrimary(c, depth + 1);
  while (c.matchOp('^')) {
    // Left-associative (2^3^2 = 64); the right operand may carry its own
    // unary sign (2^-3) but must not swallow further ^ operators.
    left = { kind: 'binary', op: '^', left, right: parsePowerOperand(c, depth + 1) };
  }
  return left;
}

function parsePowerOperand(c: Cursor, depth: number): ExprNode {
  guard(c, depth);
  if (c.matchOp('-')) return { kind: 'unary', op: '-', operand: parsePowerOperand(c, depth + 1) };
  if (c.matchOp('+')) return parsePowerOperand(c, depth + 1);
  return parsePrimary(c, depth + 1);
}

function parsePrimary(c: Cursor, depth: number): ExprNode {
  guard(c, depth);
  const t = c.peek();
  if (!t) throw basicError('SYNTAX', c.line);

  if (t.kind === 'number') {
    c.next();
    return { kind: 'num', value: t.value };
  }
  if (t.kind === 'string') {
    c.next();
    return { kind: 'str', value: t.value };
  }
  if (t.kind === 'op' && t.op === '(') {
    c.next();
    const inner = parseExpression(c, depth + 1);
    c.expectOp(')');
    return inner;
  }
  if (t.kind === 'keyword' && t.word === 'FN') {
    c.next();
    const name = c.peek();
    if (name?.kind !== 'ident') throw basicError('SYNTAX', c.line);
    c.next();
    c.expectOp('(');
    const arg = parseExpression(c, depth + 1);
    c.expectOp(')');
    return { kind: 'userfn', name: name.name, arg };
  }
  if (t.kind === 'keyword' && BUILTIN_FUNCTIONS.has(t.word)) {
    c.next();
    c.expectOp('(');
    const args: ExprNode[] = [parseExpression(c, depth + 1)];
    while (c.matchOp(',')) args.push(parseExpression(c, depth + 1));
    c.expectOp(')');
    return { kind: 'builtin', fn: t.word, args };
  }
  if (t.kind === 'ident') {
    c.next();
    if (c.matchOp('(')) {
      const indices: ExprNode[] = [parseExpression(c, depth + 1)];
      while (c.matchOp(',')) indices.push(parseExpression(c, depth + 1));
      c.expectOp(')');
      return { kind: 'arr', name: t.name, indices };
    }
    return { kind: 'var', name: t.name };
  }

  throw basicError('SYNTAX', c.line);
}

const checkedNumber = checkOverflow;

export function evaluateExpr(node: ExprNode, env: ExprEnv): Value {
  switch (node.kind) {
    case 'num':
      return node.value;
    case 'str':
      return node.value;
    case 'var':
      return readVariable(node.name, env);
    case 'arr':
      return env.vars.getArray(
        node.name,
        node.indices.map((ix) => asNumber(evaluateExpr(ix, env), env.line)),
        env.line,
      );
    case 'unary': {
      if (node.op === '-') return checkedNumber(-asNumber(evaluateExpr(node.operand, env), env.line), env.line);
      // NOT: 16-bit integer complement (-x-1).
      return -toInt16(asNumber(evaluateExpr(node.operand, env), env.line), env.line) - 1;
    }
    case 'binary':
      return evaluateBinary(node, env);
    case 'builtin':
      return callBuiltin(node.fn, node.args.map((a) => evaluateExpr(a, env)), env);
    case 'userfn': {
      const fn = env.vars.lookupFn(node.name, env.line);
      const arg = asNumber(evaluateExpr(node.arg, env), env.line);
      // FN evaluates its body with the parameter temporarily bound.
      const saved = env.vars.get(fn.param);
      env.vars.set(fn.param, arg, env.line);
      try {
        return asNumber(evaluateExpr(fn.body as ExprNode, env), env.line);
      } finally {
        env.vars.set(fn.param, saved, env.line);
      }
    }
  }
}

function readVariable(name: string, env: ExprEnv): Value {
  // Reserved system variables.
  if (name === 'TI') return env.ti();
  if (name === 'TI$') return env.ti$();
  if (name === 'ST') return env.st();
  return env.vars.get(name);
}

function evaluateBinary(node: Extract<ExprNode, { kind: 'binary' }>, env: ExprEnv): Value {
  const left = evaluateExpr(node.left, env);
  const right = evaluateExpr(node.right, env);
  const line = env.line;

  switch (node.op) {
    case '+':
      if (typeof left === 'string' || typeof right === 'string') {
        const result = asString(left, line) + asString(right, line);
        if (result.length > 255) throw basicError('STRING TOO LONG', line);
        return result;
      }
      return checkedNumber(left + asNumber(right, line), line);
    case '-':
      return checkedNumber(asNumber(left, line) - asNumber(right, line), line);
    case '*':
      return checkedNumber(asNumber(left, line) * asNumber(right, line), line);
    case '/': {
      const divisor = asNumber(right, line);
      if (divisor === 0) throw basicError('DIVISION BY ZERO', line);
      return checkedNumber(asNumber(left, line) / divisor, line);
    }
    case '^':
      return checkedNumber(Math.pow(asNumber(left, line), asNumber(right, line)), line);
    case 'AND':
      return toInt16(asNumber(left, line), line) & toInt16(asNumber(right, line), line);
    case 'OR':
      return toInt16(asNumber(left, line), line) | toInt16(asNumber(right, line), line);
    default:
      return compare(node.op, left, right, line);
  }
}

function compare(op: string, left: Value, right: Value, line?: number): number {
  let cmp: number;
  if (typeof left === 'string' && typeof right === 'string') {
    cmp = left < right ? -1 : left > right ? 1 : 0;
  } else if (typeof left === 'number' && typeof right === 'number') {
    cmp = left < right ? -1 : left > right ? 1 : 0;
  } else {
    throw basicError('TYPE MISMATCH', line);
  }
  const truth = (b: boolean) => (b ? -1 : 0);
  switch (op) {
    case '=':
      return truth(cmp === 0);
    case '<':
      return truth(cmp < 0);
    case '>':
      return truth(cmp > 0);
    case '<=':
      return truth(cmp <= 0);
    case '>=':
      return truth(cmp >= 0);
    case '<>':
      return truth(cmp !== 0);
    default:
      throw basicError('SYNTAX', line);
  }
}
