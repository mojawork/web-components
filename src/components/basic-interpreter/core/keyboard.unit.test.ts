import { describe, it, expect } from '@stencil/vitest';

import { KeyQueue, keyEventToPetscii, NO_KEY } from './keyboard';

describe('KeyQueue', () => {
  it('is a FIFO capped at the authentic 10 entries', () => {
    const q = new KeyQueue();
    for (let i = 0; i < 12; i++) q.push(65 + i);
    expect(q.size).toBe(10);
    expect(q.pop()).toBe(65);
  });
  it('tracks the current key for PEEK(197) and resets when drained', () => {
    const q = new KeyQueue();
    expect(q.currentKey()).toBe(NO_KEY);
    q.push(70);
    expect(q.currentKey()).toBe(70);
    q.pop();
    expect(q.currentKey()).toBe(NO_KEY);
  });
});

describe('keyEventToPetscii', () => {
  const ev = (key: string, opts: Partial<{ ctrlKey: boolean; shiftKey: boolean }> = {}) => ({
    key,
    ctrlKey: opts.ctrlKey ?? false,
    shiftKey: opts.shiftKey ?? false,
  });

  it('maps letters to uppercase PETSCII', () => {
    expect(keyEventToPetscii(ev('a'))).toBe(65);
    expect(keyEventToPetscii(ev('Z'))).toBe(90);
    expect(keyEventToPetscii(ev('5'))).toBe(53);
    expect(keyEventToPetscii(ev('"'))).toBe(34);
  });
  it('maps editing and cursor keys', () => {
    expect(keyEventToPetscii(ev('Enter'))).toBe(13);
    expect(keyEventToPetscii(ev('Backspace'))).toBe(20);
    expect(keyEventToPetscii(ev('ArrowDown'))).toBe(17);
    expect(keyEventToPetscii(ev('ArrowUp'))).toBe(145);
    expect(keyEventToPetscii(ev('ArrowLeft'))).toBe(157);
    expect(keyEventToPetscii(ev('ArrowRight'))).toBe(29);
    expect(keyEventToPetscii(ev('Home'))).toBe(19);
    expect(keyEventToPetscii(ev('Home', { shiftKey: true }))).toBe(147); // CLR
    expect(keyEventToPetscii(ev('Escape'))).toBe(3); // RUN/STOP
  });
  it('Ctrl+1..8 are color codes, Ctrl+9/0 reverse on/off', () => {
    expect(keyEventToPetscii(ev('1', { ctrlKey: true }))).toBe(144); // black
    expect(keyEventToPetscii(ev('2', { ctrlKey: true }))).toBe(5); // white
    expect(keyEventToPetscii(ev('9', { ctrlKey: true }))).toBe(18);
    expect(keyEventToPetscii(ev('0', { ctrlKey: true }))).toBe(146);
  });
  it('ignores keys without a C64 meaning', () => {
    expect(keyEventToPetscii(ev('F5'))).toBeUndefined();
    expect(keyEventToPetscii(ev('Meta'))).toBeUndefined();
    expect(keyEventToPetscii(ev('x', { ctrlKey: true }))).toBeUndefined();
  });
});
