import { PETSCII, PETSCII_COLORS, petsciiToScreenCode, screenCodeToGlyph, asciiToPetscii } from './petscii';

export const COLS = 40;
export const ROWS = 25;
export const SCREEN_RAM = 1024;
export const COLOR_RAM = 55296;

/**
 * The 40×25 C64 screen model — the single source of truth for everything
 * visible. `chars` holds authentic screen codes (bit 7 = reverse video) so
 * PEEK(1024+i) behaves; `glyphs` holds the unicode codepoint actually
 * rendered. The two diverge only for non-PETSCII unicode printed by scripts
 * (e.g. the Pacman demo's 'ᗧ'), which stores screen code 63 ('?') but keeps
 * the real glyph.
 */
export class Screen64 {
  readonly chars = new Uint8Array(COLS * ROWS);
  readonly glyphs = new Uint32Array(COLS * ROWS);
  readonly color = new Uint8Array(COLS * ROWS);

  border = 14;
  background = 6;
  currentColor = 14;
  reverse = false;
  cursorRow = 0;
  cursorCol = 0;

  /** Bumped on every visible mutation; the host re-renders when it changes. */
  version = 0;

  constructor() {
    this.clear();
  }

  private touch(): void {
    this.version++;
  }

  offsetOf(row: number, col: number): number {
    return row * COLS + col;
  }

  get cursorOffset(): number {
    return this.offsetOf(this.cursorRow, this.cursorCol);
  }

  clear(): void {
    this.chars.fill(32);
    this.glyphs.fill(32);
    this.color.fill(this.currentColor);
    this.cursorRow = 0;
    this.cursorCol = 0;
    this.touch();
  }

  home(): void {
    this.cursorRow = 0;
    this.cursorCol = 0;
    this.touch();
  }

  /** POKE into screen RAM: value is an authentic screen code (bit 7 = reverse). */
  pokeChar(offset: number, screenCode: number): void {
    this.chars[offset] = screenCode & 0xff;
    this.glyphs[offset] = screenCodeToGlyph(screenCode & 0x7f);
    this.touch();
  }

  pokeColor(offset: number, colorIndex: number): void {
    this.color[offset] = colorIndex & 0x0f;
    this.touch();
  }

  /** Write one printable cell at the cursor and advance (wrap + scroll). */
  private putCell(screenCode: number, glyph: number): void {
    const offset = this.cursorOffset;
    this.chars[offset] = this.reverse ? screenCode | 0x80 : screenCode;
    this.glyphs[offset] = glyph;
    this.color[offset] = this.currentColor;
    this.cursorCol++;
    if (this.cursorCol >= COLS) {
      this.cursorCol = 0;
      this.cursorRow++;
      if (this.cursorRow >= ROWS) this.scrollUp();
    }
    this.touch();
  }

  scrollUp(): void {
    this.chars.copyWithin(0, COLS);
    this.glyphs.copyWithin(0, COLS);
    this.color.copyWithin(0, COLS);
    const last = COLS * (ROWS - 1);
    this.chars.fill(32, last);
    this.glyphs.fill(32, last);
    this.color.fill(this.currentColor, last);
    this.cursorRow = ROWS - 1;
    this.touch();
  }

  newline(): void {
    this.cursorCol = 0;
    this.cursorRow++;
    if (this.cursorRow >= ROWS) this.scrollUp();
    this.touch();
  }

  /** Interpret one PETSCII code (printable or control). */
  writePetscii(code: number): void {
    switch (code) {
      case PETSCII.RETURN:
        this.reverse = false; // RETURN cancels reverse mode (authentic)
        this.newline();
        return;
      case PETSCII.CLR:
        this.clear();
        return;
      case PETSCII.HOME:
        this.home();
        return;
      case PETSCII.DOWN:
        this.cursorRow < ROWS - 1 ? this.cursorRow++ : this.scrollUp();
        this.touch();
        return;
      case PETSCII.UP:
        if (this.cursorRow > 0) this.cursorRow--;
        this.touch();
        return;
      case PETSCII.RIGHT:
        this.cursorCol++;
        if (this.cursorCol >= COLS) {
          this.cursorCol = 0;
          this.cursorRow < ROWS - 1 ? this.cursorRow++ : this.scrollUp();
        }
        this.touch();
        return;
      case PETSCII.LEFT:
        if (this.cursorCol > 0) this.cursorCol--;
        else if (this.cursorRow > 0) {
          this.cursorRow--;
          this.cursorCol = COLS - 1;
        }
        this.touch();
        return;
      case PETSCII.DEL: {
        // Move left and blank the cell (line-editor style).
        if (this.cursorCol > 0) this.cursorCol--;
        else if (this.cursorRow > 0) {
          this.cursorRow--;
          this.cursorCol = COLS - 1;
        }
        const offset = this.cursorOffset;
        this.chars[offset] = 32;
        this.glyphs[offset] = 32;
        this.touch();
        return;
      }
      case PETSCII.RVS_ON:
        this.reverse = true;
        return;
      case PETSCII.RVS_OFF:
        this.reverse = false;
        return;
      default: {
        const colorIndex = PETSCII_COLORS[code];
        if (colorIndex !== undefined) {
          this.currentColor = colorIndex;
          return;
        }
        const screenCode = petsciiToScreenCode(code);
        if (screenCode !== undefined) {
          this.putCell(screenCode, screenCodeToGlyph(screenCode));
        }
        // Unhandled control codes are ignored.
      }
    }
  }

  /**
   * Print a JS string: chars with codes < 256 pass through the PETSCII pipe
   * (lowercase mapped to uppercase); anything else renders as its own glyph
   * with screen code 63 ('?') behind it so PEEK stays sane.
   */
  printText(text: string): void {
    for (const ch of text) {
      const code = ch.codePointAt(0)!;
      if (code < 256) {
        this.writePetscii(asciiToPetscii(code));
      } else {
        this.putCell(63, code);
      }
    }
  }

  /** The rendered text of one row (for tests and the host). */
  rowText(row: number): string {
    let out = '';
    for (let col = 0; col < COLS; col++) {
      out += String.fromCodePoint(this.glyphs[this.offsetOf(row, col)]);
    }
    return out;
  }

  /** Full screen text, rows joined with newlines, trailing blanks trimmed per row. */
  text(): string {
    const rows: string[] = [];
    for (let row = 0; row < ROWS; row++) {
      rows.push(this.rowText(row).replace(/ +$/, ''));
    }
    return rows.join('\n');
  }
}
