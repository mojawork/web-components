import { describe, it, expect } from '@stencil/vitest';

import { MemoryDatasette } from './datasette';
import { Interpreter } from './executor';
import { C64Random } from './functions';
import { KeyQueue } from './keyboard';
import { Screen64 } from './screen';

function makeMachine() {
  const screen = new Screen64();
  const keys = new KeyQueue();
  const storage = new MemoryDatasette();
  // Deterministic fake clock that advances per call, so TI-based delay
  // loops (e.g. the pacman demo) terminate quickly under test.
  let fakeMs = 0;
  const interp = new Interpreter({ screen, keys, storage, random: new C64Random(42), now: () => (fakeMs += 5) });
  return { screen, keys, storage, interp };
}

/** Pump tick() to quiescence; returns the machine for assertions. */
function drain(m: ReturnType<typeof makeMachine>, maxTicks = 2000): void {
  for (let i = 0; i < maxTicks; i++) {
    const r = m.interp.tick(1000);
    if (r.kind === 'idle' || r.kind === 'ready' || r.kind === 'waiting-key' || r.kind === 'break') return;
  }
  throw new Error('machine did not settle');
}

function runProgram(source: string) {
  const m = makeMachine();
  m.interp.loadProgramText(source);
  m.interp.run();
  drain(m);
  return m;
}

function typeKeys(m: ReturnType<typeof makeMachine>, text: string): void {
  for (const ch of text) m.keys.push(ch === '\n' ? 13 : ch.toUpperCase().charCodeAt(0));
}

const screenText = (m: ReturnType<typeof makeMachine>) => m.screen.text();

describe('executor — PRINT', () => {
  it('prints numbers with sign padding and trailing space', () => {
    const m = runProgram('10 PRINT 42;-7');
    expect(screenText(m)).toContain(' 42 -7');
  });
  it('evaluates full expressions', () => {
    const m = runProgram('10 PRINT 2+3*4');
    expect(screenText(m)).toContain(' 14');
  });
  it('semicolon joins, missing separator ends with newline', () => {
    const m = runProgram('10 PRINT "A";"B"\n20 PRINT "C"');
    expect(screenText(m)).toContain('AB\nC');
  });
  it('comma advances to 10-column zones', () => {
    const m = runProgram('10 PRINT "A","B"');
    expect(m.screen.rowText(0)).toBe('A         B' + ' '.repeat(29));
  });
  it('TAB positions the cursor', () => {
    const m = runProgram('10 PRINT TAB(5);"X"');
    expect(m.screen.rowText(0).indexOf('X')).toBe(5);
  });
  it('trailing semicolon suppresses the newline', () => {
    const m = runProgram('10 PRINT "A";\n20 PRINT "B"');
    expect(screenText(m)).toContain('AB');
  });
});

describe('executor — control flow', () => {
  it('GOTO and IF THEN <line>', () => {
    const m = runProgram(['10 I=I+1', '20 IF I<3 THEN 10', '30 PRINT "I=";I'].join('\n'));
    expect(screenText(m)).toContain('I= 3');
  });
  it('IF false skips the rest of the line', () => {
    const m = runProgram('10 IF 0 THEN PRINT "XX":PRINT "YY"\n20 PRINT "ZZ"');
    expect(screenText(m)).not.toContain('XX');
    expect(screenText(m)).not.toContain('YY');
    expect(screenText(m)).toContain('ZZ');
  });
  it('IF true executes the full THEN tail', () => {
    const m = runProgram('10 IF 1 THEN PRINT "A":PRINT "B"');
    expect(screenText(m)).toContain('A\nB');
  });
  it('GOSUB/RETURN nest', () => {
    const m = runProgram(['10 GOSUB 100', '20 PRINT "BACK"', '30 END', '100 PRINT "SUB"', '110 RETURN'].join('\n'));
    expect(screenText(m)).toContain('SUB\nBACK');
  });
  it('ON..GOTO picks the nth target and falls through on 0/out-of-range', () => {
    const m = runProgram(['10 X=2', '20 ON X GOTO 100,200,300', '30 PRINT "NO"', '100 PRINT "ONE":END', '200 PRINT "TWO":END', '300 PRINT "THREE":END'].join('\n'));
    expect(screenText(m)).toContain('TWO');
    const m2 = runProgram('10 ON 0 GOTO 100\n20 PRINT "FALL"\n100 PRINT "X"');
    expect(screenText(m2)).toContain('FALL');
  });
  it('?RETURN WITHOUT GOSUB ERROR', () => {
    const m = runProgram('10 RETURN');
    expect(screenText(m)).toContain('?RETURN WITHOUT GOSUB ERROR IN 10');
  });
  it("GOTO to a missing line → ?UNDEF'D STATEMENT", () => {
    const m = runProgram('10 GOTO 999');
    expect(screenText(m)).toContain("?UNDEF'D STATEMENT ERROR IN 10");
  });
});

describe('executor — FOR/NEXT', () => {
  it('runs with STEP and default step 1', () => {
    const m = runProgram('10 FOR I=1 TO 3:PRINT I;:NEXT');
    expect(screenText(m)).toContain(' 1  2  3');
  });
  it('STEP -1 counts down', () => {
    const m = runProgram('10 FOR I=3 TO 1 STEP -1:PRINT I;:NEXT I');
    expect(screenText(m)).toContain(' 3  2  1');
  });
  it('body executes at least once (condition checked at NEXT)', () => {
    const m = runProgram('10 FOR I=5 TO 1:PRINT "ONCE":NEXT');
    expect(screenText(m)).toContain('ONCE');
    expect(screenText(m).match(/ONCE/g)).toHaveLength(1);
  });
  it('nested loops and NEXT J,I', () => {
    const m = runProgram('10 FOR I=1 TO 2:FOR J=1 TO 2:PRINT I;J;:NEXT J,I\n20 PRINT "END"');
    expect(screenText(m)).toContain(' 1  1  1  2  2  1  2  2');
  });
  it('expressions in bounds (FOR I=1 TO N+1)', () => {
    const m = runProgram('10 N=2\n20 FOR I=1 TO N+1:PRINT I;:NEXT');
    expect(screenText(m)).toContain(' 1  2  3');
  });
  it('?NEXT WITHOUT FOR ERROR', () => {
    const m = runProgram('10 NEXT');
    expect(screenText(m)).toContain('?NEXT WITHOUT FOR ERROR IN 10');
  });
});

describe('executor — variables, DIM, DEF FN', () => {
  it('implicit and explicit LET, string and int vars', () => {
    const m = runProgram('10 LET A=1.5\n20 B%=2.9\n30 C$="HI"\n40 PRINT A;B%;C$');
    expect(screenText(m)).toContain(' 1.5  2 HI');
  });
  it('arrays with DIM and auto-DIM', () => {
    const m = runProgram('10 DIM A(2,2)\n20 A(1,2)=7\n30 B(3)=9\n40 PRINT A(1,2);B(3)');
    expect(screenText(m)).toContain(' 7  9');
  });
  it('?BAD SUBSCRIPT ERROR IN line', () => {
    const m = runProgram('10 DIM A(2)\n20 A(3)=1');
    expect(screenText(m)).toContain('?BAD SUBSCRIPT ERROR IN 20');
  });
  it('DEF FN and FN calls', () => {
    const m = runProgram('10 DEF FN S(X)=X*X\n20 PRINT FN S(5)');
    expect(screenText(m)).toContain(' 25');
  });
});

describe('executor — DATA/READ/RESTORE', () => {
  it('reads numbers and strings across lines', () => {
    const m = runProgram(['10 DATA 1, 2.5, HELLO', '20 DATA "A,B"', '30 READ A,B,C$,D$', '40 PRINT A;B;C$;D$'].join('\n'));
    expect(screenText(m)).toContain(' 1  2.5 HELLOA,B');
  });
  it('RESTORE rewinds the data pointer', () => {
    const m = runProgram('10 DATA 7\n20 READ A:RESTORE:READ B\n30 PRINT A+B');
    expect(screenText(m)).toContain(' 14');
  });
  it('?OUT OF DATA ERROR', () => {
    const m = runProgram('10 DATA 1\n20 READ A,B');
    expect(screenText(m)).toContain('?OUT OF DATA ERROR IN 20');
  });
});

describe('executor — STOP/CONT/END', () => {
  it('STOP prints BREAK IN line and CONT resumes', () => {
    const m = runProgram('10 PRINT "A"\n20 STOP\n30 PRINT "B"');
    expect(screenText(m)).toContain('BREAK IN 20');
    expect(screenText(m)).not.toContain('B\n');
    m.interp.executeDirectLine('CONT');
    drain(m);
    expect(screenText(m)).toContain('B');
  });
  it("editing the program kills CONT (?CAN'T CONTINUE)", () => {
    const m = runProgram('10 STOP\n20 PRINT "B"');
    m.interp.executeDirectLine('15 REM EDIT');
    m.interp.executeDirectLine('CONT');
    drain(m);
    expect(screenText(m)).toContain("?CAN'T CONTINUE ERROR");
  });
  it('END finishes silently with READY.', () => {
    const m = runProgram('10 END\n20 PRINT "NEVER"');
    expect(screenText(m)).toContain('READY.');
    expect(screenText(m)).not.toContain('NEVER');
  });
});

describe('executor — POKE/PEEK/WAIT/SYS', () => {
  it('POKE screen RAM renders; PEEK reads back', () => {
    // 1500 lies below the lines PRINT touches, so the poked cell survives.
    const m = runProgram('10 POKE 1500,1\n20 PRINT PEEK(1500)');
    expect(m.screen.chars[1500 - 1024]).toBe(1);
    expect(screenText(m)).toContain(' 1');
  });
  it('POKE 53280/53281 set border and background', () => {
    const m = runProgram('10 POKE 53280,0:POKE 53281,15');
    expect(m.screen.border).toBe(0);
    expect(m.screen.background).toBe(15);
  });
  it('WAIT proceeds when the condition is already met; SYS is a no-op', () => {
    const m = runProgram('10 POKE 49152,255\n20 WAIT 49152,1\n30 SYS 64738\n40 PRINT "DONE"');
    expect(screenText(m)).toContain('DONE');
  });
});

describe('executor — GET and INPUT', () => {
  it('GET pops one key or yields empty/zero', () => {
    const m = makeMachine();
    m.interp.loadProgramText('10 GET A$:GET B$:GET C\n20 PRINT "[";A$;"]";C');
    m.keys.push(88); // 'X'
    m.interp.run();
    drain(m);
    expect(screenText(m)).toContain('[X] 0');
  });
  it('INPUT assigns strings and numbers from typed keys', () => {
    const m = makeMachine();
    m.interp.loadProgramText('10 INPUT "NAME";N$\n20 INPUT A\n30 PRINT N$;A');
    m.interp.run();
    drain(m); // waiting for keys now
    typeKeys(m, 'HI\n');
    drain(m);
    typeKeys(m, '42\n');
    drain(m);
    expect(screenText(m)).toContain('NAME? HI');
    expect(screenText(m)).toContain('HI 42');
  });
  it('non-numeric input for a numeric target → ?REDO FROM START', () => {
    const m = makeMachine();
    m.interp.loadProgramText('10 INPUT A\n20 PRINT A*2');
    m.interp.run();
    drain(m);
    typeKeys(m, 'ABC\n');
    drain(m);
    expect(screenText(m)).toContain('?REDO FROM START');
    typeKeys(m, '21\n');
    drain(m);
    expect(screenText(m)).toContain(' 42');
  });
  it('INPUT in direct mode → ?ILLEGAL DIRECT', () => {
    const m = makeMachine();
    m.interp.executeDirectLine('INPUT A');
    drain(m);
    expect(screenText(m)).toContain('?ILLEGAL DIRECT ERROR');
  });
});

describe('executor — direct mode and program editing', () => {
  it('executes any statement immediately', () => {
    const m = makeMachine();
    m.interp.executeDirectLine('PRINT 2+3*4');
    drain(m);
    expect(screenText(m)).toContain(' 14');
    m.interp.executeDirectLine('FOR I=1 TO 3:PRINT I;:NEXT');
    drain(m);
    expect(screenText(m)).toContain(' 1  2  3');
  });
  it('enters, replaces, deletes and LISTs program lines', () => {
    const m = makeMachine();
    m.interp.executeDirectLine('10 PRINT "A"');
    m.interp.executeDirectLine('20 PRINT "B"');
    m.interp.executeDirectLine('10 PRINT "A2"');
    m.interp.executeDirectLine('20');
    m.interp.executeDirectLine('LIST');
    drain(m);
    expect(screenText(m)).toContain('10 PRINT "A2"');
    expect(screenText(m)).not.toContain('PRINT "B"');
  });
  it('boots with the authentic banner', () => {
    const m = makeMachine();
    m.interp.boot();
    expect(screenText(m)).toContain('**** COMMODORE 64 BASIC V2 ****');
    expect(screenText(m)).toContain('64K RAM SYSTEM  38911 BASIC BYTES FREE');
    expect(screenText(m)).toContain('READY.');
  });
  it('keyboard keys drive the direct-mode editor', () => {
    const m = makeMachine();
    typeKeys(m, 'PRINT 5*5\n');
    drain(m);
    expect(screenText(m)).toContain('PRINT 5*5'); // echo
    expect(screenText(m)).toContain(' 25');
  });
  it('unknown commands yield ?SYNTAX ERROR (no HELP/CLS pseudo-commands)', () => {
    const m = makeMachine();
    m.interp.executeDirectLine('HELP');
    drain(m);
    expect(screenText(m)).toContain('?SYNTAX ERROR');
  });
});

describe('executor — LOAD/SAVE/VERIFY (datasette)', () => {
  it('SAVE, NEW, LOAD round-trip and VERIFY OK', () => {
    const m = makeMachine();
    m.interp.executeDirectLine('10 PRINT "HELLO"');
    m.interp.executeDirectLine('SAVE "T"');
    drain(m);
    m.interp.executeDirectLine('NEW');
    drain(m);
    m.interp.executeDirectLine('LOAD "T"');
    drain(m);
    m.interp.executeDirectLine('VERIFY "T"');
    drain(m);
    m.interp.executeDirectLine('RUN');
    drain(m);
    expect(screenText(m)).toContain('SAVING T');
    expect(screenText(m)).toContain('SEARCHING FOR T');
    expect(screenText(m)).toContain('OK');
    expect(screenText(m)).toContain('HELLO');
  });
  it('LOAD"$" lists the directory as a program', () => {
    const m = makeMachine();
    m.storage.save('GAME', '10 PRINT "X"');
    m.interp.executeDirectLine('LOAD "$"');
    drain(m);
    m.interp.executeDirectLine('LIST');
    drain(m);
    expect(screenText(m)).toContain('"GAME" PRG');
  });
  it('?FILE NOT FOUND and ?MISSING FILE NAME', () => {
    const m = makeMachine();
    m.interp.executeDirectLine('LOAD "NOPE"');
    drain(m);
    expect(screenText(m)).toContain('?FILE NOT FOUND ERROR');
    m.interp.executeDirectLine('SAVE');
    drain(m);
    expect(screenText(m)).toContain('?MISSING FILE NAME ERROR');
  });
  it('device statements raise authentic stubs', () => {
    const m = makeMachine();
    m.interp.executeDirectLine('OPEN 1,8,15');
    drain(m);
    expect(screenText(m)).toContain('?DEVICE NOT PRESENT ERROR');
  });
});

describe('executor — interruption', () => {
  it('requestStop breaks an endless loop with BREAK IN line', () => {
    const m = makeMachine();
    m.interp.loadProgramText('10 GOTO 10');
    m.interp.run();
    m.interp.tick(500);
    m.interp.tick(500); // still running — no runaway kill anymore
    m.interp.requestStop();
    const r = m.interp.tick(500);
    expect(r.kind).toBe('break');
    expect(screenText(m)).toContain('BREAK IN 10');
  });
});

describe('executor — golden demo fixtures', () => {
  it('credits.bas renders the credits screen', async () => {
    const { CREDITS_BAS } = await import('../scripts');
    const m = makeMachine();
    m.interp.loadProgramText(CREDITS_BAS);
    m.interp.run();
    drain(m);
    expect(screenText(m)).toContain('MOJAWORK STUDIOS');
    expect(screenText(m)).toContain('COMMODORE 64 BASIC V2');
    expect(screenText(m)).toContain('READY.');
  });
  it('cactus.bas: dig, water, find fridolin (full playthrough)', async () => {
    const { CACTUS_BAS } = await import('../scripts');
    const m = makeMachine();
    m.interp.loadProgramText(CACTUS_BAS);
    m.interp.run();
    drain(m);
    expect(screenText(m)).toContain('CACTUS CARL IS LOOKING FOR HIS');
    expect(screenText(m)).toContain('-- DESERT --');
    const play = (cmds: string[]) => {
      for (const cmd of cmds) {
        typeKeys(m, cmd + '\n');
        drain(m);
      }
    };
    // the canyon wall spells out both hints
    play(['N']);
    expect(screenText(m)).toContain("'FRIDOLIN LOVES BLOOMING FLOWERS.'");
    expect(screenText(m)).toContain("'LOOSEN THE SOIL, THEN WATER IT.'");
    // fetch the shovel from the dune, the water from the oasis
    play(['S', 'W', 'TAKE']);
    expect(screenText(m)).toContain('YOU TAKE THE OLD SHOVEL.');
    play(['E', 'E', 'TAKE', 'N']);
    // watering hard soil fails with a hint, digging without shovel would too
    play(['WATER']);
    expect(screenText(m)).toContain('RUNS OFF. LOOSEN IT FIRST (DIG).');
    play(['DIG', 'WATER']);
    expect(screenText(m)).toContain('IT IS FRIDOLIN! YOU FOUND HIM!');
    expect(screenText(m)).toContain('DONE IN 11 TURNS.');
    expect(screenText(m)).toContain('*** WELL DONE - THE END ***');
    expect(screenText(m)).toContain('READY.');
  });
  it('pacman.bas fills the screen with dots, eats them all and ends', async () => {
    const { PACMAN_BAS } = await import('../scripts');
    const m = makeMachine();
    m.interp.loadProgramText(PACMAN_BAS);
    m.interp.run();
    drain(m, 20000);
    // Every dot (screen code 46) has been eaten — the only period left on
    // screen is the one in "READY.".
    expect(Array.from(m.screen.chars).filter((c) => c === 46)).toHaveLength(1);
    // After blinking, pacman vanishes — the screen is completely empty.
    expect(Array.from(m.screen.chars).filter((c) => c === 81)).toHaveLength(0);
    expect(screenText(m)).toContain('READY.');
  });
});
