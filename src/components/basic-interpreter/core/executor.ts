import { Storage64 } from './datasette';
import { BasicError, basicError } from './errors';
import { ExprEnv, ExprNode, evaluateExpr } from './expression';
import { C64Random } from './functions';
import { KeyQueue } from './keyboard';
import { Memory } from './memory';
import { parseDataItems, parseStatements, Assignable, PrintItem, Statement } from './parser';
import { tokenize } from './tokenizer';
import { PETSCII } from './petscii';
import { Program } from './program';
import { Screen64, COLS } from './screen';
import { Value, asNumber, asString, formatC64Number, toAddress, toByte, toInt16, varTypeOf, parseC64Number } from './values';
import { Variables } from './variables';

export type TickResult =
  | { kind: 'idle' } // direct mode, waiting for keys
  | { kind: 'running' } // budget exhausted, more work queued
  | { kind: 'paced' } // a PRINT completed; host should wait printDelay
  | { kind: 'waiting-key' } // INPUT needs keys
  | { kind: 'break' } // RUN/STOP honoured
  | { kind: 'ready' }; // program finished, back at the prompt

export type InterpreterState = 'direct' | 'running' | 'input';

interface ExecPos {
  /** undefined = immediate (direct-mode) statement buffer. */
  lineNum?: number;
  stmts: Statement[];
  idx: number;
}

interface ForFrame {
  varName: string; // normalized
  limit: number;
  step: number;
  resume: ExecPos;
}

interface InputState {
  targets: Assignable[];
  targetIdx: number;
  buffer: string;
}

export interface InterpreterDeps {
  screen: Screen64;
  keys: KeyQueue;
  storage: Storage64;
  random?: C64Random;
  now?: () => number;
}

const BANNER = ['', '    **** COMMODORE 64 BASIC V2 ****', '', ' 64K RAM SYSTEM  38911 BASIC BYTES FREE'];

/**
 * The BASIC V2 machine: an explicit step machine with a reified program
 * counter, FOR/GOSUB stacks and a DATA pointer. `tick(budget)` executes up to
 * `budget` statements; INPUT and the direct-mode line editor are wait states
 * fed from the KeyQueue, so the host only pushes keys, pumps tick() and
 * renders the screen model.
 */
export class Interpreter {
  readonly screen: Screen64;
  readonly keys: KeyQueue;
  readonly memory: Memory;
  readonly program = new Program();
  readonly vars = new Variables();

  private storage: Storage64;
  private random: C64Random;
  private now: () => number;
  private tiBase: number;

  state: InterpreterState = 'direct';
  private pos: ExecPos | null = null;
  private forStack: ForFrame[] = [];
  private gosubStack: ExecPos[] = [];
  private dataItems: Array<string | number> = [];
  private dataIdx = 0;
  private dataVersion = -1;
  private contPos: ExecPos | null = null;
  private contVersion = -1;
  private stopRequested = false;
  private lineBuffer = '';
  private inputState: InputState | null = null;
  private env: ExprEnv;

  constructor(deps: InterpreterDeps) {
    this.screen = deps.screen;
    this.keys = deps.keys;
    this.storage = deps.storage;
    this.random = deps.random ?? new C64Random();
    this.now = deps.now ?? (() => Date.now());
    this.tiBase = this.now();
    this.memory = new Memory(this.screen, () => this.keys.currentKey());
    this.env = {
      vars: this.vars,
      rnd: (arg) => this.random.next(arg),
      peek: (addr) => this.memory.peek(addr),
      pos: () => this.screen.cursorCol,
      fre: () => 38911,
      ti: () => this.jiffies(),
      ti$: () => this.tiString(),
      st: () => 0,
    };
  }

  private jiffies(): number {
    return Math.floor(((this.now() - this.tiBase) * 60) / 1000) % (24 * 3600 * 60);
  }

  private tiString(): string {
    const seconds = Math.floor(this.jiffies() / 60);
    const h = Math.floor(seconds / 3600) % 24;
    const m = Math.floor((seconds % 3600) / 60);
    const s = seconds % 60;
    return [h, m, s].map((x) => String(x).padStart(2, '0')).join('');
  }

  boot(): void {
    for (const line of BANNER) {
      this.screen.printText(line);
      this.screen.writePetscii(PETSCII.RETURN);
    }
    this.printReady();
  }

  private printReady(): void {
    if (this.screen.cursorCol > 0) this.screen.writePetscii(PETSCII.RETURN);
    this.screen.printText('READY.');
    this.screen.writePetscii(PETSCII.RETURN);
  }

  /** RUN/STOP analog (Stop button / Escape). */
  requestStop(): void {
    if (this.state !== 'direct') this.stopRequested = true;
  }

  /** Feed a whole program (src loading / hot reload) without echo. */
  loadProgramText(text: string): void {
    this.program.clear();
    for (const rawLine of text.split(/\r?\n/)) {
      const match = rawLine.match(/^\s*(\d+)\s?(.*)$/);
      if (match) this.program.enterLine(Number(match[1]), match[2]);
    }
  }

  /** Start RUN programmatically (demo buttons / auto-run). */
  run(): void {
    this.beginRun();
  }

  /** Type a line of text into the machine as if entered on the keyboard. */
  executeDirectLine(text: string): void {
    this.handleDirectLine(text);
  }

  tick(budget: number): TickResult {
    for (let steps = 0; steps < budget; steps++) {
      if (this.stopRequested) {
        this.stopRequested = false;
        if (this.state !== 'direct') {
          this.breakRun();
          return { kind: 'break' };
        }
      }
      switch (this.state) {
        case 'direct': {
          const progress = this.directModeStep();
          if (!progress) return { kind: 'idle' };
          break;
        }
        case 'input': {
          const result = this.inputModeStep();
          if (result) return result;
          break;
        }
        case 'running': {
          const result = this.runStep();
          if (result) return result;
          break;
        }
      }
    }
    return this.state === 'running' ? { kind: 'running' } : { kind: 'idle' };
  }

  // ── direct mode (line editor) ────────────────────────────────────────────

  private directModeStep(): boolean {
    const key = this.keys.pop();
    if (key === undefined) return false;
    if (key === PETSCII.RETURN) {
      const line = this.lineBuffer;
      this.lineBuffer = '';
      this.screen.writePetscii(PETSCII.RETURN);
      this.handleDirectLine(line);
      return true;
    }
    if (key === PETSCII.DEL) {
      if (this.lineBuffer.length > 0) {
        this.lineBuffer = this.lineBuffer.slice(0, -1);
        this.screen.writePetscii(PETSCII.DEL);
      }
      return true;
    }
    if (key === 3) return true; // RUN/STOP in direct mode: ignore
    this.screen.writePetscii(key);
    if (key >= 32 && this.lineBuffer.length < 80) {
      this.lineBuffer += String.fromCharCode(key);
    }
    return true;
  }

  private handleDirectLine(text: string): void {
    const trimmed = text.trim();
    if (trimmed === '') return;
    const lineEntry = trimmed.match(/^(\d+)\s?(.*)$/);
    if (lineEntry) {
      const num = Number(lineEntry[1]);
      if (num > 63999) {
        this.reportError(basicError('SYNTAX'));
        return;
      }
      try {
        this.program.enterLine(num, lineEntry[2]);
      } catch (e) {
        this.reportError(e as BasicError);
      }
      return;
    }
    try {
      const stmts = parseStatements(tokenize(trimmed));
      this.pos = { stmts, idx: 0 };
      this.state = 'running';
    } catch (e) {
      this.reportError(e as BasicError);
    }
  }

  // ── running mode ─────────────────────────────────────────────────────────

  private runStep(): TickResult | undefined {
    const pos = this.pos;
    if (!pos) {
      this.finishRun();
      return { kind: 'ready' };
    }
    if (pos.idx >= pos.stmts.length) {
      if (!this.advanceLine()) return { kind: 'ready' };
      return undefined;
    }
    const stmt = pos.stmts[pos.idx];
    this.env.line = pos.lineNum;
    try {
      return this.executeStatement(stmt);
    } catch (e) {
      if (e instanceof BasicError) {
        if (e.line === undefined) e.line = pos.lineNum;
        this.reportError(e);
        return { kind: 'ready' };
      }
      throw e;
    }
  }

  /** Move past the end of the current statement list to the next line. */
  private advanceLine(): boolean {
    const pos = this.pos!;
    if (pos.lineNum === undefined) {
      this.finishRun();
      return false;
    }
    const next = this.program.lineAfter(pos.lineNum);
    if (next === undefined) {
      this.finishRun();
      return false;
    }
    this.pos = { lineNum: next, stmts: this.program.statementsOf(next), idx: 0 };
    return true;
  }

  private advance(): undefined {
    this.pos!.idx++;
    return undefined;
  }

  private jumpTo(target: number): undefined {
    const lineNum = this.program.resolve(target, this.pos?.lineNum);
    this.pos = { lineNum, stmts: this.program.statementsOf(lineNum), idx: 0 };
    return undefined;
  }

  private finishRun(): void {
    this.state = 'direct';
    this.pos = null;
    this.inputState = null;
    this.printReady();
  }

  private breakRun(): void {
    const line = this.pos?.lineNum;
    this.contPos = this.pos ? { ...this.pos } : null;
    this.contVersion = this.program.version;
    if (this.screen.cursorCol > 0) this.screen.writePetscii(PETSCII.RETURN);
    this.screen.printText(line !== undefined ? `BREAK IN ${line}` : 'BREAK');
    this.screen.writePetscii(PETSCII.RETURN);
    this.state = 'direct';
    this.pos = null;
    this.inputState = null;
    this.printReady();
  }

  private reportError(error: BasicError): void {
    if (this.screen.cursorCol > 0) this.screen.writePetscii(PETSCII.RETURN);
    this.screen.printText(error.format());
    this.screen.writePetscii(PETSCII.RETURN);
    this.state = 'direct';
    this.pos = null;
    this.inputState = null;
    this.contPos = null;
    this.printReady();
  }

  private beginRun(startLine?: number): undefined {
    this.vars.clear();
    this.forStack = [];
    this.gosubStack = [];
    this.rebuildData();
    this.contPos = null;
    const first = startLine ?? this.program.firstLine();
    if (first === undefined) {
      this.finishRun();
      return undefined;
    }
    const lineNum = this.program.resolve(first);
    this.pos = { lineNum, stmts: this.program.statementsOf(lineNum), idx: 0 };
    this.state = 'running';
    return undefined;
  }

  private rebuildData(): void {
    this.dataItems = [];
    this.dataIdx = 0;
    for (const num of this.program.order()) {
      const tokens = this.program.get(num)!.tokens;
      for (let i = 0; i < tokens.length; i++) {
        const t = tokens[i];
        if (t.kind === 'keyword' && t.word === 'DATA' && tokens[i + 1]?.kind === 'raw') {
          this.dataItems.push(...parseDataItems((tokens[i + 1] as { text: string }).text));
        }
      }
    }
    this.dataVersion = this.program.version;
  }

  // ── statement dispatch ───────────────────────────────────────────────────

  private executeStatement(stmt: Statement): TickResult | undefined {
    const line = this.pos?.lineNum;
    switch (stmt.kind) {
      case 'rem':
        return this.advance();

      case 'end':
        this.contPos = { ...this.pos!, idx: this.pos!.idx + 1 };
        this.contVersion = this.program.version;
        this.finishRun();
        return { kind: 'ready' };

      case 'stop': {
        // Advance first so CONT resumes after the STOP statement.
        this.pos!.idx++;
        this.breakRun();
        return { kind: 'break' };
      }

      case 'cont': {
        if (!this.contPos || this.contVersion !== this.program.version) {
          throw basicError("CAN'T CONTINUE", line);
        }
        this.pos = { ...this.contPos };
        this.state = 'running';
        return undefined;
      }

      case 'new':
        this.program.clear();
        this.doClr();
        this.finishRun();
        return { kind: 'ready' };

      case 'clr':
        this.doClr();
        return this.advance();

      case 'run':
        return this.beginRun(stmt.line);

      case 'goto':
        return this.jumpTo(stmt.target);

      case 'gosub': {
        this.gosubStack.push({ ...this.pos!, idx: this.pos!.idx + 1 });
        return this.jumpTo(stmt.target);
      }

      case 'return': {
        const resume = this.gosubStack.pop();
        if (!resume) throw basicError('RETURN WITHOUT GOSUB', line);
        this.pos = { ...resume };
        return undefined;
      }

      case 'on': {
        const index = Math.floor(asNumber(this.evaluate(stmt.expr), line));
        if (index < 0 || index > 255) throw basicError('ILLEGAL QUANTITY', line);
        if (index === 0 || index > stmt.targets.length) return this.advance();
        const target = stmt.targets[index - 1];
        if (stmt.mode === 'gosub') {
          this.gosubStack.push({ ...this.pos!, idx: this.pos!.idx + 1 });
        }
        return this.jumpTo(target);
      }

      case 'let': {
        const value = this.evaluate(stmt.value);
        this.assign(stmt.target, value, line);
        return this.advance();
      }

      case 'setti': {
        const value = asString(this.evaluate(stmt.value), line);
        if (!/^\d{6}$/.test(value)) throw basicError('ILLEGAL QUANTITY', line);
        const h = Number(value.slice(0, 2));
        const m = Number(value.slice(2, 4));
        const s = Number(value.slice(4, 6));
        if (h > 23 || m > 59 || s > 59) throw basicError('ILLEGAL QUANTITY', line);
        this.tiBase = this.now() - (h * 3600 + m * 60 + s) * 1000;
        return this.advance();
      }

      case 'if': {
        const cond = asNumber(this.evaluate(stmt.cond), line);
        if (cond === 0) {
          // False: skip the rest of the line (THEN owns it).
          this.pos!.idx = this.pos!.stmts.length;
          return undefined;
        }
        if (stmt.thenLine !== undefined) return this.jumpTo(stmt.thenLine);
        this.pos = { lineNum: this.pos!.lineNum, stmts: stmt.thenStmts!, idx: 0 };
        return undefined;
      }

      case 'for': {
        const from = asNumber(this.evaluate(stmt.from), line);
        const limit = asNumber(this.evaluate(stmt.to), line);
        const step = stmt.step ? asNumber(this.evaluate(stmt.step), line) : 1;
        const varName = this.vars.normalize(stmt.varName);
        this.vars.set(varName, from, line);
        // Re-using the loop variable discards that frame and everything above it.
        const existing = this.forStack.findIndex((f) => f.varName === varName);
        if (existing >= 0) this.forStack.length = existing;
        this.forStack.push({ varName, limit, step, resume: { ...this.pos!, idx: this.pos!.idx + 1 } });
        return this.advance();
      }

      case 'next': {
        const names = stmt.vars.length > 0 ? stmt.vars : [undefined];
        for (const name of names) {
          let frameIdx: number;
          if (name === undefined) {
            frameIdx = this.forStack.length - 1;
            if (frameIdx < 0) throw basicError('NEXT WITHOUT FOR', line);
          } else {
            const normalized = this.vars.normalize(name);
            frameIdx = this.forStack.map((f) => f.varName).lastIndexOf(normalized);
            if (frameIdx < 0) throw basicError('NEXT WITHOUT FOR', line);
          }
          this.forStack.length = frameIdx + 1; // inner loops are discarded
          const frame = this.forStack[frameIdx];
          const value = asNumber(this.vars.get(frame.varName), line) + frame.step;
          this.vars.set(frame.varName, value, line);
          const continues = frame.step >= 0 ? value <= frame.limit : value >= frame.limit;
          if (continues) {
            this.pos = { ...frame.resume };
            return undefined;
          }
          this.forStack.pop();
        }
        return this.advance();
      }

      case 'print':
        this.executePrint(stmt.items, line);
        this.pos!.idx++;
        return { kind: 'paced' };

      case 'input': {
        if (line === undefined) throw basicError('ILLEGAL DIRECT');
        if (stmt.prompt) this.screen.printText(stmt.prompt);
        this.screen.printText('? ');
        this.inputState = { targets: stmt.targets, targetIdx: 0, buffer: '' };
        this.state = 'input';
        return undefined;
      }

      case 'get': {
        const key = this.keys.pop();
        const target = stmt.target;
        if (varTypeOf(target.name) === 'string') {
          this.assign(target, key === undefined ? '' : String.fromCharCode(key), line);
        } else if (key === undefined) {
          this.assign(target, 0, line);
        } else {
          const ch = String.fromCharCode(key);
          if (!/^\d$/.test(ch)) throw basicError('SYNTAX', line);
          this.assign(target, Number(ch), line);
        }
        return this.advance();
      }

      case 'dim': {
        for (const decl of stmt.decls) {
          const dims = decl.dims.map((d) => toInt16(asNumber(this.evaluate(d), line), line));
          this.vars.dim(decl.name, dims, line);
        }
        return this.advance();
      }

      case 'data':
        return this.advance();

      case 'read': {
        if (this.dataVersion !== this.program.version) this.rebuildData();
        for (const target of stmt.targets) {
          if (this.dataIdx >= this.dataItems.length) throw basicError('OUT OF DATA', line);
          const item = this.dataItems[this.dataIdx++];
          if (varTypeOf(target.name) === 'string') {
            this.assign(target, typeof item === 'number' ? formatC64Number(item).trim() : item, line);
          } else {
            if (typeof item !== 'number') throw basicError('SYNTAX', line);
            this.assign(target, item, line);
          }
        }
        return this.advance();
      }

      case 'restore':
        this.dataIdx = 0;
        return this.advance();

      case 'deffn':
        this.vars.defineFn(stmt.name, stmt.param, stmt.body);
        return this.advance();

      case 'poke': {
        const addr = toAddress(asNumber(this.evaluate(stmt.addr), line), line);
        const value = toByte(asNumber(this.evaluate(stmt.value), line), line);
        this.memory.poke(addr, value);
        return this.advance();
      }

      case 'wait': {
        const addr = toAddress(asNumber(this.evaluate(stmt.addr), line), line);
        const mask = toByte(asNumber(this.evaluate(stmt.mask), line), line);
        const invert = stmt.invert ? toByte(asNumber(this.evaluate(stmt.invert), line), line) : 0;
        if (((this.memory.peek(addr) ^ invert) & mask) === 0) {
          return { kind: 'running' }; // stay on this statement
        }
        return this.advance();
      }

      case 'sys':
        toAddress(asNumber(this.evaluate(stmt.addr), line), line);
        return this.advance(); // no machine language here — authentic no-op

      case 'list': {
        for (const text of this.program.list(stmt.from, stmt.to)) {
          this.screen.printText(text);
          this.screen.writePetscii(PETSCII.RETURN);
        }
        return this.advance();
      }

      case 'save': {
        const name = this.fileName(stmt.name, line);
        this.screen.printText(`SAVING ${name}`);
        this.screen.writePetscii(PETSCII.RETURN);
        this.storage.save(name, this.program.text());
        return this.advance();
      }

      case 'load':
        return this.executeLoad(stmt.name, line);

      case 'verify': {
        const name = this.fileName(stmt.name, line);
        this.screen.printText(`VERIFYING ${name}`);
        this.screen.writePetscii(PETSCII.RETURN);
        const stored = this.storage.load(name);
        if (stored === undefined) throw basicError('FILE NOT FOUND', line);
        if (stored !== this.program.text()) throw basicError('VERIFY', line);
        this.screen.printText('OK');
        this.screen.writePetscii(PETSCII.RETURN);
        return this.advance();
      }

      case 'device': {
        if (stmt.word === 'CLOSE') return this.advance();
        if (stmt.word === 'OPEN') throw basicError('DEVICE NOT PRESENT', line);
        throw basicError('FILE NOT OPEN', line);
      }
    }
  }

  private doClr(): void {
    this.vars.clear();
    this.forStack = [];
    this.gosubStack = [];
    this.dataIdx = 0;
    this.contPos = null;
  }

  private fileName(expr: ExprNode | undefined, line?: number): string {
    if (!expr) throw basicError('MISSING FILE NAME', line);
    const name = asString(this.evaluate(expr), line).toUpperCase();
    if (name === '') throw basicError('MISSING FILE NAME', line);
    return name;
  }

  private executeLoad(nameExpr: ExprNode | undefined, line?: number): TickResult | undefined {
    const name = this.fileName(nameExpr, line);
    this.screen.printText(`SEARCHING FOR ${name}`);
    this.screen.writePetscii(PETSCII.RETURN);
    if (name === '$') {
      // Directory listing replaces the program, LIST shows it (authentic).
      this.program.clear();
      this.doClr();
      this.program.enterLine(0, `REM "MWORK DATASETTE" 00`);
      this.storage.list().forEach((entry, i) => {
        const blocks = Math.floor((this.storage.load(entry)?.length ?? 0) / 256) + 1;
        this.program.enterLine(i + 1, `REM ${blocks} "${entry}" PRG`);
      });
      this.screen.printText('LOADING');
      this.screen.writePetscii(PETSCII.RETURN);
      this.finishRun();
      return { kind: 'ready' };
    }
    const stored = this.storage.load(name);
    if (stored === undefined) throw basicError('FILE NOT FOUND', line);
    this.screen.printText('LOADING');
    this.screen.writePetscii(PETSCII.RETURN);
    this.loadProgramText(stored);
    this.doClr();
    // LOAD halts to the prompt (chained program LOADs are not emulated).
    this.finishRun();
    return { kind: 'ready' };
  }

  // ── PRINT ────────────────────────────────────────────────────────────────

  private executePrint(items: PrintItem[], line?: number): void {
    let suppressNewline = false;
    for (const item of items) {
      suppressNewline = false;
      switch (item.kind) {
        case 'expr': {
          const value = this.evaluate(item.expr);
          if (typeof value === 'number') {
            this.screen.printText(formatC64Number(value) + ' ');
          } else {
            this.screen.printText(value);
          }
          break;
        }
        case 'comma': {
          // Advance to the next 10-column zone (newline from the last zone).
          const target = (Math.floor(this.screen.cursorCol / 10) + 1) * 10;
          if (target >= COLS) this.screen.writePetscii(PETSCII.RETURN);
          else while (this.screen.cursorCol < target) this.screen.writePetscii(PETSCII.RIGHT);
          suppressNewline = true;
          break;
        }
        case 'semicolon':
          suppressNewline = true;
          break;
        case 'tab': {
          const target = toByte(asNumber(this.evaluate(item.expr), line), line);
          while (this.screen.cursorCol < Math.min(target, COLS - 1)) this.screen.writePetscii(PETSCII.RIGHT);
          suppressNewline = true;
          break;
        }
        case 'spc': {
          const count = toByte(asNumber(this.evaluate(item.expr), line), line);
          for (let i = 0; i < count; i++) this.screen.writePetscii(PETSCII.RIGHT);
          suppressNewline = true;
          break;
        }
      }
    }
    if (!suppressNewline) this.screen.writePetscii(PETSCII.RETURN);
  }

  // ── INPUT wait state ─────────────────────────────────────────────────────

  private inputModeStep(): TickResult | undefined {
    const input = this.inputState!;
    const key = this.keys.pop();
    if (key === undefined) return { kind: 'waiting-key' };

    if (key === PETSCII.RETURN) {
      this.screen.writePetscii(PETSCII.RETURN);
      return this.consumeInputLine(input);
    }
    if (key === PETSCII.DEL) {
      if (input.buffer.length > 0) {
        input.buffer = input.buffer.slice(0, -1);
        this.screen.writePetscii(PETSCII.DEL);
      }
      return undefined;
    }
    if (key === 3) return undefined; // RUN/STOP handled via requestStop
    this.screen.writePetscii(key);
    if (key >= 32 && input.buffer.length < 80) input.buffer += String.fromCharCode(key);
    return undefined;
  }

  private consumeInputLine(input: InputState): TickResult | undefined {
    const line = this.pos?.lineNum;
    const items = splitInputItems(input.buffer);
    let itemIdx = 0;
    while (input.targetIdx < input.targets.length && itemIdx < items.length) {
      const target = input.targets[input.targetIdx];
      const raw = items[itemIdx];
      if (varTypeOf(target.name) === 'string') {
        this.assign(target, raw, line);
      } else {
        if (raw.trim() === '' || !/^[\s]*[+-]?(\d+(\.\d*)?|\.\d+)(E[+-]?\d+)?\s*$/i.test(raw)) {
          this.screen.printText('?REDO FROM START');
          this.screen.writePetscii(PETSCII.RETURN);
          this.screen.printText('? ');
          input.buffer = '';
          input.targetIdx = 0;
          return undefined;
        }
        this.assign(target, parseC64Number(raw), line);
      }
      input.targetIdx++;
      itemIdx++;
    }
    if (input.targetIdx < input.targets.length) {
      this.screen.printText('?? ');
      input.buffer = '';
      return undefined;
    }
    if (itemIdx < items.length) {
      this.screen.printText('?EXTRA IGNORED');
      this.screen.writePetscii(PETSCII.RETURN);
    }
    this.inputState = null;
    this.state = 'running';
    this.pos!.idx++;
    return undefined;
  }

  // ── helpers ──────────────────────────────────────────────────────────────

  private evaluate(node: ExprNode): Value {
    return evaluateExpr(node, this.env);
  }

  private assign(target: Assignable, value: Value, line?: number): void {
    if (target.indices) {
      const indices = target.indices.map((ix) => asNumber(this.evaluate(ix), line));
      this.vars.setArray(target.name, indices, value, line);
    } else {
      this.vars.set(target.name, value, line);
    }
  }
}

/** INPUT parsing: comma-separated, quotes protect commas. */
function splitInputItems(buffer: string): string[] {
  const items: string[] = [];
  let current = '';
  let inQuotes = false;
  for (const ch of buffer) {
    if (ch === '"') {
      inQuotes = !inQuotes;
      continue;
    }
    if (ch === ',' && !inQuotes) {
      items.push(current.trim());
      current = '';
      continue;
    }
    current += ch;
  }
  items.push(current.trim());
  return items;
}
