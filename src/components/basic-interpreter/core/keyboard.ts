import { PETSCII, PETSCII_COLORS } from './petscii';

const BUFFER_SIZE = 10; // authentic C64 keyboard buffer length
const NO_KEY = 64; // value of locations 197/203 when no key is down

/** FIFO of PETSCII codes feeding GET, INPUT and the direct-mode editor. */
export class KeyQueue {
  private buffer: number[] = [];
  private last = NO_KEY;

  push(code: number): void {
    if (this.buffer.length < BUFFER_SIZE) this.buffer.push(code);
    this.last = code;
  }

  pop(): number | undefined {
    const code = this.buffer.shift();
    if (this.buffer.length === 0) this.last = NO_KEY;
    return code;
  }

  get size(): number {
    return this.buffer.length;
  }

  /** For PEEK(197)/PEEK(203): a rough "currently pressed key" signal. */
  currentKey(): number {
    return this.last;
  }

  keyReleased(): void {
    this.last = NO_KEY;
  }

  clear(): void {
    this.buffer.length = 0;
    this.last = NO_KEY;
  }
}

/**
 * Map a DOM KeyboardEvent to a PETSCII code, or undefined if the key has no
 * C64 meaning. Letters arrive uppercase (the default charset), Ctrl+1..8
 * produce the color codes, Ctrl+9/0 reverse on/off.
 */
export function keyEventToPetscii(ev: Pick<KeyboardEvent, 'key' | 'ctrlKey' | 'shiftKey'>): number | undefined {
  const { key, ctrlKey } = ev;

  if (ctrlKey) {
    const colorByDigit: Record<string, number> = {
      '1': 144, '2': 5, '3': 28, '4': 159, '5': 156, '6': 30, '7': 31, '8': 158,
      '9': PETSCII.RVS_ON, '0': PETSCII.RVS_OFF,
    };
    const code = colorByDigit[key];
    if (code !== undefined) return code;
    return undefined;
  }

  switch (key) {
    case 'Enter':
      return PETSCII.RETURN;
    case 'Backspace':
    case 'Delete':
      return PETSCII.DEL;
    case 'ArrowDown':
      return PETSCII.DOWN;
    case 'ArrowUp':
      return PETSCII.UP;
    case 'ArrowRight':
      return PETSCII.RIGHT;
    case 'ArrowLeft':
      return PETSCII.LEFT;
    case 'Home':
      return ev.shiftKey ? 147 : PETSCII.HOME;
    case 'Escape':
      return 3; // RUN/STOP
  }

  if (key.length === 1) {
    const code = key.toUpperCase().codePointAt(0)!;
    if (code >= 32 && code < 256) return code;
  }
  return undefined;
}

export { NO_KEY, PETSCII_COLORS };
