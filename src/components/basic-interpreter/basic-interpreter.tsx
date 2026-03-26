import { Component, h, State, Element, Prop } from '@stencil/core';
import { SCRIPTS } from './scripts';

@Component({
  tag: 'mwork-basic-interpreter',
  styleUrl: 'basic-interpreter.css',
  shadow: true,
})
export class BasicInterpreter {
  @Element() el: HTMLElement;
  @Prop() printDelay: number = 100;
  @Prop() loadDelay: number = 3000;
  @Prop() src: string;
  @Prop() hotReload: boolean = false;
  @Prop() pollingIntervalMs: number = 2000;
  @State() history: string[] = [
    '    **** COMMODORE 64 BASIC V2 ****',
    '',
    ' 64K RAM SYSTEM  38911 BASIC BYTES FREE',
    '',
    'READY.',
  ];
  @State() currentLine: string = '';

  private textarea: HTMLTextAreaElement;
  private program: Map<number, string> = new Map();
  private variables: Map<string, any> = new Map();
  private lastFetchedScript: string = '';
  private pollingInterval: any;
  private screenMemory: Map<number, number> = new Map();
  private screenRows: number = 25;
  private screenCols: number = 40;
  private memoryStart: number = 1024;
  private stopRequested: boolean = false;
  private isRunning: boolean = false;

  componentDidLoad() {
    this.focusTextarea();
    this.scrollToBottom();

    if (this.src) {
      this.fetchAndLoadScript();
      if (this.hotReload) {
        this.startPolling();
      }
    }
  }

  disconnectedCallback() {
    this.stopPolling();
  }

  private startPolling() {
    this.stopPolling();
    this.pollingInterval = setInterval(() => {
      this.fetchAndLoadScript();
    }, this.pollingIntervalMs);
  }

  private stopPolling() {
    if (this.pollingInterval) {
      clearInterval(this.pollingInterval);
    }
  }

  private async fetchAndLoadScript() {
    if (!this.src) return;
    try {
      const response = await fetch(this.src);
      if (response.ok) {
        const script = await response.text();
        if (script !== this.lastFetchedScript) {
          const isInitialLoad = this.lastFetchedScript === '';
          this.lastFetchedScript = script;
          this.loadScript(script, !isInitialLoad);
        }
      }
    } catch (e) {
      console.error('Error fetching script:', e);
    }
  }

  componentDidUpdate() {
    this.scrollToBottom();
  }

  private focusTextarea() {
    if (this.textarea) {
      this.textarea.focus();
    }
  }

  private handleKeyDown(ev: KeyboardEvent) {
    if (ev.key === 'Enter') {
      ev.preventDefault();
      this.executeCommand();
    }
  }

  private evaluatePrintExpr(expr: string): { type: 'text' | 'cls' | 'home'; value?: string }[] {
    const result: { type: 'text' | 'cls' | 'home'; value?: string }[] = [];
    let remaining = expr.trim();
    let currentText = '';

    while (remaining.length > 0) {
      if (remaining.startsWith('"')) {
        const end = remaining.indexOf('"', 1);
        if (end === -1) {
          currentText += remaining.slice(1);
          remaining = '';
        } else {
          currentText += remaining.slice(1, end);
          remaining = remaining.slice(end + 1).trim();
          while (remaining.startsWith(';') || remaining.startsWith(',')) {
            remaining = remaining.slice(1).trim();
          }
        }
      } else if (remaining.toUpperCase().startsWith('CHR$(')) {
        const end = remaining.indexOf(')', 5);
        if (end === -1) {
          currentText += remaining;
          remaining = '';
          break;
        }
        const n = parseInt(remaining.slice(5, end));
        remaining = remaining.slice(end + 1).trim();
        while (remaining.startsWith(';') || remaining.startsWith(',')) {
          remaining = remaining.slice(1).trim();
        }
        if (n === 147) {
          if (currentText) result.push({ type: 'text', value: currentText });
          currentText = '';
          result.push({ type: 'cls' });
        } else if (n === 19) {
          if (currentText) result.push({ type: 'text', value: currentText });
          currentText = '';
          result.push({ type: 'home' });
        } else {
          currentText += String.fromCharCode(n);
        }
      } else if (remaining.toUpperCase().startsWith('TAB(')) {
        const end = remaining.indexOf(')', 4);
        if (end !== -1) {
          const tabValExpr = remaining.slice(4, end).trim();
          let tabVal = 0;
          if (this.variables.has(tabValExpr.toUpperCase())) {
            tabVal = parseInt(this.variables.get(tabValExpr.toUpperCase()));
          } else {
            tabVal = parseInt(tabValExpr);
          }
          if (!isNaN(tabVal)) {
            currentText += ' '.repeat(Math.max(0, tabVal));
          }
          remaining = remaining.slice(end + 1).trim();
          while (remaining.startsWith(';') || remaining.startsWith(',')) {
            remaining = remaining.slice(1).trim();
          }
        } else {
          currentText += remaining;
          remaining = '';
        }
      } else if (remaining.toUpperCase().startsWith('RND(')) {
        const end = remaining.indexOf(')', 4);
        if (end !== -1) {
          const val = Math.random();
          currentText += val.toString().slice(0, 8);
          remaining = remaining.slice(end + 1).trim();
          while (remaining.startsWith(';') || remaining.startsWith(',')) {
            remaining = remaining.slice(1).trim();
          }
        } else {
          currentText += remaining;
          remaining = '';
        }
      } else {
        // Try to see if it's a variable
        let varNameMatch = remaining.match(/^([A-Z][A-Z0-9]*)/i);
        if (varNameMatch) {
          const varName = varNameMatch[1].toUpperCase();
          if (this.variables.has(varName)) {
            currentText += this.variables.get(varName);
            remaining = remaining.slice(varName.length).trim();
            while (remaining.startsWith(';') || remaining.startsWith(',')) {
              remaining = remaining.slice(1).trim();
            }
          } else {
            currentText += remaining[0];
            remaining = remaining.slice(1);
          }
        } else {
          currentText += remaining[0];
          remaining = remaining.slice(1);
        }
      }
    }

    result.push({ type: 'text', value: currentText });
    return result;
  }

  private applyPrint(expr: string, output: string[]): string[] {
    const parts = this.evaluatePrintExpr(expr);
    let result = output;
    for (const part of parts) {
      if (part.type === 'cls') {
        result = [];
      } else {
        result = [...result, part.value ?? ''];
      }
    }
    return result;
  }

  private currentPrintingLine: string = '';

  private async runProgram() {
    if (this.isRunning) {
      this.stopRequested = true;
      // Wait a bit for the other loop to exit
      await new Promise(r => setTimeout(r, 100));
    }
    this.isRunning = true;
    this.stopRequested = false;

    const lines = Array.from(this.program.entries()).sort((a, b) => a[0] - b[0]);
    let output: string[] = [];
    let pc = 0;
    const maxSteps = 10000;
    let steps = 0;
    let cleared = false;
    let homed = false;
    this.variables.clear();
    this.screenMemory.clear();
    this.currentPrintingLine = '';

    const forStacks: Map<string, { startIdx: number; endVal: number; step: number }> = new Map();

    // Convert program to flattened statements to support multiple statements per line
    const flatStatements: { lineNum: number; stmt: string }[] = [];
    for (const [lineNum, fullStmt] of lines) {
      const parts = fullStmt.split(':');
      for (const part of parts) {
        flatStatements.push({ lineNum, stmt: part.trim() });
      }
    }

    while (pc < flatStatements.length && steps < maxSteps) {
      if (this.stopRequested) {
        this.isRunning = false;
        return;
      }
      steps++;
      const { lineNum, stmt } = flatStatements[pc];
      const stmtTrimmed = stmt.trim();
      const stmtUpper = stmtTrimmed.toUpperCase();

      if (stmtUpper === 'END') {
        if (this.currentPrintingLine) {
          output.push(this.currentPrintingLine);
          this.currentPrintingLine = '';
        }
        break;
      } else if (stmtUpper.startsWith('FOR ')) {
        // FOR I = 1 TO 10
        const match = stmtUpper.match(/^FOR\s+([A-Z][A-Z0-9]*)\s*=\s*(.+)\s+TO\s+(.+)$/);
        if (match) {
          const varName = match[1];
          const startExpr = match[2].trim();
          const endExpr = match[3].trim();

          const startVal = parseFloat(this.variables.get(startExpr) || startExpr);
          const endVal = parseFloat(this.variables.get(endExpr) || endExpr);

          this.variables.set(varName, startVal.toString());
          forStacks.set(varName, { startIdx: pc, endVal, step: 1 });
        }
        pc++;
      } else if (stmtUpper.startsWith('NEXT')) {
        const varName = stmtUpper.slice(4).trim();
        const forInfo = forStacks.get(varName);
        if (forInfo) {
          const currentVal = parseFloat(this.variables.get(varName));
          const nextVal = currentVal + forInfo.step;
          if (nextVal <= forInfo.endVal) {
            this.variables.set(varName, nextVal.toString());
            pc = forInfo.startIdx + 1;
            continue;
          } else {
            forStacks.delete(varName);
          }
        }
        pc++;
      } else if (stmtUpper === 'PRINT' || stmtUpper.startsWith('PRINT ') || stmtUpper.startsWith('PRINT"') || stmtUpper.startsWith('PRINT(')) {
        let expr = '';
        if (stmtUpper.startsWith('PRINT ')) {
          expr = stmtTrimmed.slice(6).trim();
        } else if (stmtUpper.startsWith('PRINT"')) {
          expr = stmtTrimmed.slice(5).trim();
        } else if (stmtUpper.startsWith('PRINT(')) {
          expr = stmtTrimmed.slice(5).trim();
        } else {
          // Plain PRINT
          expr = '';
        }

        const parts = this.evaluatePrintExpr(expr);
        for (const part of parts) {
          if (part.type === 'cls') {
            output = [];
            cleared = true;
            homed = false;
            this.currentPrintingLine = '';
          } else if (part.type === 'home') {
            output = [];
            homed = true;
            cleared = false;
            this.currentPrintingLine = '';
          } else {
            this.currentPrintingLine += part.value ?? '';
          }
        }

        const trimmedExpr = expr.trim();
        if (!(trimmedExpr.endsWith(';') || trimmedExpr.endsWith(','))) {
          output.push(this.currentPrintingLine);
          this.currentPrintingLine = '';
        }

        // Update history incrementally for animation
        this.updateHistoryDuringRun(output, cleared || homed);

        // Wait specified delay after each PRINT as requested
        if (this.printDelay > 0) {
          await new Promise(resolve => setTimeout(resolve, this.printDelay));
        }

        if (this.stopRequested) {
          this.isRunning = false;
          return;
        }

        pc++;
        continue;
      } else if (stmtUpper.startsWith('POKE ')) {
        // POKE 1024+X, 81
        const commaIdx = stmtUpper.indexOf(',');
        if (commaIdx !== -1) {
          const addrExpr = stmtUpper.slice(5, commaIdx).trim();
          const valExpr = stmtUpper.slice(commaIdx + 1).trim();

          const addr = this.evaluateNumericExpr(addrExpr);
          const val = this.evaluateNumericExpr(valExpr);

          this.screenMemory.set(addr, val);
          this.updateHistoryDuringRun(output, cleared || homed);
        }
        pc++;
      } else if (stmtUpper.startsWith('GOTO ')) {
        const targetLine = parseInt(stmtUpper.slice(5).trim());
        const targetIdx = flatStatements.findIndex(({ lineNum: n }) => n === targetLine);
        if (targetIdx === -1) {
          output = [...output, `?UNDEFINED STATEMENT ERROR IN ${lineNum}`];
          break;
        }
        pc = targetIdx;
      } else if (stmtUpper.startsWith('IF ')) {
        // Simple IF: IF X > Y THEN LINE
        const match = stmtUpper.match(/^IF\s+(.+)\s+(THEN|GOTO)\s+(.+)$/);
        if (match) {
          const condition = match[1].trim();
          const target = match[3].trim();
          let conditionMet = false;

          // Check for numeric comparison: X > Y, X < Y, X = Y
          const compMatch = condition.match(/^(.+)\s*([<>=])\s*(.*)$/i);
          if (compMatch) {
            const leftExpr = compMatch[1].trim();
            const leftVal = this.evaluateNumericExpr(leftExpr);

            const op = compMatch[2];
            const rightExpr = compMatch[3].trim();
            const rightVal = this.evaluateNumericExpr(rightExpr);

            if (op === '<') conditionMet = leftVal < rightVal;
            else if (op === '>') conditionMet = leftVal > rightVal;
            else if (op === '=') conditionMet = leftVal === rightVal;
          } else {
            // Truthy/Falsy numeric value
            conditionMet = this.evaluateNumericExpr(condition) !== 0;
          }

          if (conditionMet) {
            let targetLineStr = target;
            if (targetLineStr.toUpperCase().startsWith('GOTO ')) {
              targetLineStr = targetLineStr.slice(5).trim();
            }
            const targetLine = parseInt(targetLineStr);
            if (!isNaN(targetLine)) {
              const targetIdx = flatStatements.findIndex(({ lineNum: n }) => n === targetLine);
              if (targetIdx === -1) {
                output = [...output, `?UNDEFINED STATEMENT ERROR IN ${lineNum}`];
                break;
              }
              pc = targetIdx;
              continue;
            } else {
              // It's a statement!
              // Since we split by ':', the 'target' is the first statement after THEN.
              // We just proceed to execute it by going to pc++
              pc++;
              continue;
            }
          } else {
            // Skip rest of line
            pc++;
            while (pc < flatStatements.length && flatStatements[pc].lineNum === lineNum) {
              pc++;
            }
            continue;
          }
        }
        pc++;
      } else if (stmtUpper === 'REM' || stmtUpper.startsWith('REM ')) {
        pc++;
      } else {
        // Maybe an assignment? X=1 or X=X-1
        const assignMatch = stmtTrimmed.match(/^([A-Z][A-Z0-9]*)\s*=\s*(.*)$/i);
        if (assignMatch) {
          const varName = assignMatch[1].toUpperCase();
          const expr = assignMatch[2].trim();
          this.variables.set(varName, this.evaluateNumericExpr(expr).toString());
          pc++;
        } else {
          output = [...output, `?SYNTAX ERROR IN ${lineNum}`];
          pc++;
        }
      }
    }

    if (steps >= maxSteps) {
      output = [...output, '?INFINITE LOOP DETECTED'];
    }
    this.isRunning = false;

    this.updateHistoryDuringRun(output, cleared, true);
  }

  private evaluateNumericExpr(expr: string): number {
    expr = expr.trim().toUpperCase();

    // Remove outer parentheses
    while (expr.startsWith('(') && expr.endsWith(')')) {
      expr = expr.slice(1, -1).trim();
    }

    // Handle AND (for X AND 1)
    const andMatch = expr.match(/(.+)\s+AND\s+(.+)/);
    if (andMatch) {
      return this.evaluateNumericExpr(andMatch[1]) & this.evaluateNumericExpr(andMatch[2]);
    }

    // Handle simple arithmetic: X + 1, X - 1, 1024 + X
    const arithmeticMatch = expr.match(/^(.+)\s*([+-])\s*(.+)$/);
    if (arithmeticMatch) {
      const left = arithmeticMatch[1].trim();
      const op = arithmeticMatch[2];
      const right = arithmeticMatch[3].trim();

      const leftVal = this.evaluateNumericExpr(left);
      const rightVal = this.evaluateNumericExpr(right);

      return op === '+' ? leftVal + rightVal : leftVal - rightVal;
    }

    if (expr === 'RND(1)') {
      return Math.random();
    }

    if (this.variables.has(expr)) {
      return parseFloat(this.variables.get(expr) || '0');
    }

    return parseFloat(expr) || 0;
  }

  private initialHistoryBeforeRun: string[] = [];

  private updateHistoryDuringRun(output: string[], clearedOrHomed: boolean, isFinal: boolean = false) {
    let currentLines = [...output];
    if (this.currentPrintingLine) {
      currentLines.push(this.currentPrintingLine);
    }

    // If screen memory is used, we need to overlay it.
    // For simplicity, if screen memory has any values in the 1024+ range, we render the grid.
    if (this.screenMemory.size > 0) {
      const screenLines: string[] = [];
      for (let y = 0; y < this.screenRows; y++) {
        let line = '';
        for (let x = 0; x < this.screenCols; x++) {
          const addr = this.memoryStart + y * this.screenCols + x;
          const val = this.screenMemory.get(addr) || 32;
          line += String.fromCharCode(val);
        }
        // Only add lines that are not entirely empty or are before the last non-empty line
        screenLines.push(line);
      }
      // Trim empty lines from bottom
      while (screenLines.length > 0 && screenLines[screenLines.length - 1].trim() === '') {
        screenLines.pop();
      }
      currentLines = [...currentLines, ...screenLines];
    }

    if (clearedOrHomed) {
      this.history = ['RUN', ...currentLines, ...(isFinal ? ['READY.'] : [])];
    } else {
      this.history = [...this.initialHistoryBeforeRun, ...currentLines, ...(isFinal ? ['READY.'] : [])];
    }
  }

  private executeCommand(command?: string) {
    const cmd = (command ?? this.currentLine).trim();
    const cmdUpper = cmd.toUpperCase();
    this.history = [...this.history, cmd];

    const lineMatch = cmd.match(/^(\d+)\s*(.*)$/);
    if (lineMatch) {
      const lineNum = parseInt(lineMatch[1]);
      const stmt = lineMatch[2].trim();
      if (stmt === '') {
        this.program.delete(lineNum);
      } else {
        this.program.set(lineNum, stmt);
      }
      this.history = [...this.history, 'READY.'];
      this.currentLine = '';
      return;
    }

    if (cmdUpper === 'RUN') {
      this.initialHistoryBeforeRun = [...this.history];
      this.runProgram();
      this.currentLine = '';
      return;
    } else if (cmdUpper === 'LIST') {
      if (this.program.size > 0) {
        const lines = Array.from(this.program.entries())
          .sort((a, b) => a[0] - b[0])
          .map(([n, s]) => `${n} ${s}`);
        this.history = [...this.history, ...lines];
      }
    } else if (cmdUpper === 'NEW') {
      this.stopRequested = true;
      this.program.clear();
    } else if (cmdUpper === 'CLS') {
      this.history = [];
    } else if (cmdUpper === 'HELP') {
      this.history = [...this.history, 'COMMANDS: HELP, LIST, RUN, NEW, CLS, PRINT, GOTO, END'];
    } else if (cmdUpper === 'PRINT' || cmdUpper.startsWith('PRINT ') || cmdUpper.startsWith('PRINT"')) {
      let expr = '';
      if (cmdUpper.startsWith('PRINT ')) {
        expr = cmd.slice(5).trim();
      } else if (cmdUpper.startsWith('PRINT"')) {
        expr = cmd.slice(5).trim();
      }
      this.history = this.applyPrint(expr, this.history);
    } else if (cmd !== '') {
      this.history = [...this.history, '?SYNTAX ERROR'];
    }

    this.history = [...this.history, 'READY.'];
    this.currentLine = '';
  }

  private async loadScript(script: string, isHotReload: boolean = false) {
    if (this.isRunning) {
      this.stopRequested = true;
      // Wait a bit for the other loop to exit
      await new Promise(r => setTimeout(r, 100));
    }
    this.program.clear();
    const lines = script.split('\n');
    for (const line of lines) {
      const lineMatch = line.trim().match(/^(\d+)\s*(.*)$/);
      if (lineMatch) {
        const lineNum = parseInt(lineMatch[1]);
        const stmt = lineMatch[2].trim();
        this.program.set(lineNum, stmt);
      }
    }
    this.history = [...this.history, isHotReload ? 'HOT RELOADED SCRIPT.' : 'LOADED SCRIPT.'];
    this.currentLine = '';
    this.focusTextarea();

    // Execute LIST immediately
    this.executeCommand('LIST');

    // Wait for the configured delay and then execute RUN
    setTimeout(() => {
      this.executeCommand('RUN');
    }, isHotReload ? 500 : this.loadDelay);
  }

  private scrollToBottom() {
    setTimeout(() => {
      if (this.textarea) {
        this.textarea.scrollTop = this.textarea.scrollHeight;
      }
    }, 0);
  }

  private handleInputChange(ev: Event) {
    const target = ev.target as HTMLTextAreaElement;
    const fullText = target.value;
    const historyText = this.history.join('\n');
    // Normalize both for comparison
    const normalizedFull = fullText.replace(/\r\n/g, '\n');
    const normalizedHistory = historyText.replace(/\r\n/g, '\n');

    if (normalizedFull.startsWith(normalizedHistory)) {
      this.currentLine = normalizedFull.slice(normalizedHistory.length).replace(/^[\n\r]+/, '');
    } else {
      // If history was somehow deleted or changed by user, just take the last line
      const lines = normalizedFull.split('\n');
      this.currentLine = lines[lines.length - 1];
    }
  }

  render() {
    const fullText = this.history.length > 0
      ? this.history.join('\n') + '\n' + this.currentLine
      : this.currentLine;
    return (
      <div class="c64-container">
        <div class="c64-toolbar">
          {SCRIPTS.map((item) => (
            <button class="c64-button" onClick={() => this.loadScript(item.script)}>
              {item.name}
            </button>
          ))}
        </div>
        <textarea
          ref={(el) => (this.textarea = el as HTMLTextAreaElement)}
          class="c64-textarea"
          value={fullText}
          onKeyDown={(ev) => this.handleKeyDown(ev)}
          onInput={(ev) => this.handleInputChange(ev)}
          spellcheck={false}
        ></textarea>
      </div>
    );
  }
}
