import { Screen64, SCREEN_RAM, COLOR_RAM, COLS, ROWS } from './screen';

const SCREEN_END = SCREEN_RAM + COLS * ROWS; // 2024 (exclusive)
const COLOR_END = COLOR_RAM + COLS * ROWS;
const BORDER = 53280;
const BACKGROUND = 53281;
const CURSOR_COLOR = 646;
const KEY_MATRIX = 197; // current key (also mirrored at 203)
const KEY_MATRIX_2 = 203;
const NO_KEY = 64;

/**
 * PEEK/POKE dispatch over the emulated address space: screen RAM, color RAM,
 * VIC border/background registers and the cursor-color zero-page location are
 * live; everything else is plain RAM so arbitrary POKEs are harmless.
 */
export class Memory {
  private ram?: Uint8Array;

  constructor(
    private readonly screen: Screen64,
    /** Hook for the "current key" locations 197/203 (fed by the host). */
    private readonly currentKey: () => number = () => NO_KEY,
  ) {}

  private backing(): Uint8Array {
    if (!this.ram) this.ram = new Uint8Array(65536);
    return this.ram;
  }

  peek(addr: number): number {
    if (addr >= SCREEN_RAM && addr < SCREEN_END) return this.screen.chars[addr - SCREEN_RAM];
    if (addr >= COLOR_RAM && addr < COLOR_END) return this.screen.color[addr - COLOR_RAM];
    if (addr === BORDER) return this.screen.border;
    if (addr === BACKGROUND) return this.screen.background;
    if (addr === CURSOR_COLOR) return this.screen.currentColor;
    if (addr === KEY_MATRIX || addr === KEY_MATRIX_2) return this.currentKey();
    return this.ram?.[addr] ?? 0;
  }

  poke(addr: number, value: number): void {
    if (addr >= SCREEN_RAM && addr < SCREEN_END) {
      this.screen.pokeChar(addr - SCREEN_RAM, value);
      return;
    }
    if (addr >= COLOR_RAM && addr < COLOR_END) {
      this.screen.pokeColor(addr - COLOR_RAM, value);
      return;
    }
    if (addr === BORDER) {
      this.screen.border = value & 0x0f;
      this.screen.version++;
      return;
    }
    if (addr === BACKGROUND) {
      this.screen.background = value & 0x0f;
      this.screen.version++;
      return;
    }
    if (addr === CURSOR_COLOR) {
      this.screen.currentColor = value & 0x0f;
      return;
    }
    this.backing()[addr] = value & 0xff;
  }
}
