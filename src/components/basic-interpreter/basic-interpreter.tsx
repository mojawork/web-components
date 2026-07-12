import { Component, Element, Event, EventEmitter, Host, Method, Prop, State, getAssetPath, h } from '@stencil/core';

import { LocalStorageDatasette } from './core/datasette';
import { Interpreter } from './core/executor';
import { KeyQueue, keyEventToPetscii } from './core/keyboard';
import { MonitorTheme, PALETTES } from './core/palette';
import { COLS, ROWS, Screen64 } from './core/screen';
import { SCRIPTS } from './scripts';

export type BasicMachineState = 'idle' | 'running' | 'stopped';

/**
 * A Commodore 64 with BASIC V2 as a web component. The interpreter core is
 * DOM-free (see ./core); this component renders its 40×25 screen model,
 * routes keyboard events into the key queue and pumps the step machine.
 */
@Component({
  tag: 'mwork-basic-interpreter',
  styleUrl: 'basic-interpreter.css',
  shadow: true,
  assetsDirs: ['assets'],
})
export class BasicInterpreter {
  @Element() el!: HTMLElement;

  /** Delay in ms after each PRINT statement (the typewriter pacing). */
  @Prop() printDelay = 100;
  /** Delay in ms between loading a script (src/buttons) and its auto-RUN. */
  @Prop() loadDelay = 3000;
  /** URL of a .bas file to load (and auto-run) on startup. */
  @Prop() src?: string;
  /** Poll `src` for changes and hot-reload the program. */
  @Prop() hotReload = false;
  /** Polling interval for hot reload in ms. */
  @Prop() pollingIntervalMs = 2000;
  /** Show the toolbar with the demo/STOP/EXIT buttons below the screen. */
  @Prop() showToolbar = true;
  /** Monitor look: 'color' (default), 'green' (phosphor) or 'bw' (b/w tube). */
  @Prop() theme: MonitorTheme = 'color';

  /** Machine state changes: idle (prompt), running, stopped (BREAK). */
  @Event() mworkBasicState!: EventEmitter<BasicMachineState>;

  /** Fired by the EXIT button — lets the embedding app close/leave the C64. */
  @Event() exit!: EventEmitter<void>;

  @State() private screenVersion = 0;

  private interp!: Interpreter;
  private screen!: Screen64;
  private keys!: KeyQueue;
  private screenEl?: HTMLDivElement;
  private pumpTimer?: ReturnType<typeof setTimeout>;
  private autoRunTimer?: ReturnType<typeof setTimeout>;
  private pollingInterval?: ReturnType<typeof setInterval>;
  private lastFetchedScript = '';
  private rafPending = false;
  private lastEmitted: BasicMachineState = 'idle';

  componentWillLoad(): void {
    this.screen = new Screen64();
    this.keys = new KeyQueue();
    this.interp = new Interpreter({
      screen: this.screen,
      keys: this.keys,
      storage: new LocalStorageDatasette(),
    });
    this.loadFont();
  }

  componentDidLoad(): void {
    this.interp.boot();
    this.refresh();
    this.screenEl?.focus();
    if (this.src) {
      this.fetchAndLoadScript();
      if (this.hotReload) this.startPolling();
    }
  }

  disconnectedCallback(): void {
    this.stopPolling();
    clearTimeout(this.pumpTimer);
    clearTimeout(this.autoRunTimer);
  }

  // ── public API ───────────────────────────────────────────────────────────

  /** Load a BASIC program (replaces the current one) and LIST it. */
  @Method() async loadProgram(text: string): Promise<void> {
    this.loadScript(text, false, false);
  }

  /** RUN the current program. */
  @Method() async run(): Promise<void> {
    this.interp.executeDirectLine('RUN');
    this.schedulePump(0);
  }

  /** RUN/STOP: break a running program. */
  @Method() async stop(): Promise<void> {
    this.interp.requestStop();
    this.schedulePump(0);
  }

  /** Power-cycle the machine (new interpreter, boot banner). */
  @Method() async reset(): Promise<void> {
    clearTimeout(this.autoRunTimer);
    this.componentWillLoad();
    this.interp.boot();
    this.refresh();
  }

  // ── font ─────────────────────────────────────────────────────────────────

  private loadFont(): void {
    if (typeof FontFace === 'undefined' || typeof document === 'undefined') return;
    // The shipped TS DOM lib misses the Set-like FontFaceSet API.
    const fonts = document.fonts as unknown as Set<FontFace>;
    let existing = false;
    fonts.forEach((f) => {
      if (f.family === 'PetMe64') existing = true;
    });
    if (existing) return;
    const face = new FontFace('PetMe64', `url(${getAssetPath('./assets/PetMe64.ttf')})`);
    face
      .load()
      .then(() => fonts.add(face))
      .catch(() => undefined); // monospace fallback keeps everything working
  }

  // ── script loading / hot reload (ported behaviour) ───────────────────────

  private async fetchAndLoadScript(): Promise<void> {
    if (!this.src) return;
    try {
      const response = await fetch(this.src);
      if (response.ok) {
        const script = await response.text();
        if (script !== this.lastFetchedScript) {
          const isReload = this.lastFetchedScript !== '';
          this.lastFetchedScript = script;
          this.loadScript(script, isReload);
        }
      }
    } catch (e) {
      // eslint-disable-next-line no-console
      console.error('Error fetching script:', e);
    }
  }

  private startPolling(): void {
    this.stopPolling();
    this.pollingInterval = setInterval(() => this.fetchAndLoadScript(), this.pollingIntervalMs);
  }

  private stopPolling(): void {
    if (this.pollingInterval) clearInterval(this.pollingInterval);
  }

  private loadScript(script: string, isReload: boolean, autoRun = true): void {
    this.interp.requestStop();
    this.interp.tick(1); // let the break land before replacing the program
    this.interp.loadProgramText(script);
    if (this.screen.cursorCol > 0) this.screen.writePetscii(13);
    this.screen.printText(isReload ? 'HOT RELOADED.' : 'LOADED.');
    this.screen.writePetscii(13);
    this.interp.executeDirectLine('LIST');
    this.schedulePump(0);
    clearTimeout(this.autoRunTimer);
    if (autoRun) {
      this.autoRunTimer = setTimeout(
        () => {
          this.interp.executeDirectLine('RUN');
          this.schedulePump(0);
        },
        isReload ? 500 : this.loadDelay,
      );
    }
  }

  /** Toolbar helper: load a demo script and hand focus back to the screen. */
  private loadScriptAndFocus(script: string): void {
    this.loadScript(script, false);
    this.screenEl?.focus();
  }

  // ── pump ─────────────────────────────────────────────────────────────────

  private schedulePump(delay: number): void {
    clearTimeout(this.pumpTimer);
    this.pumpTimer = setTimeout(() => this.pump(), delay);
  }

  private pump(): void {
    const result = this.interp.tick(500);
    this.refresh();
    switch (result.kind) {
      case 'running':
        this.emitState('running');
        this.schedulePump(0);
        break;
      case 'paced':
        this.emitState('running');
        this.schedulePump(this.printDelay);
        break;
      case 'break':
        this.emitState('stopped');
        this.emitState('idle');
        break;
      case 'waiting-key':
        this.emitState('running');
        break; // resumed by the next key
      default:
        this.emitState('idle');
    }
  }

  private emitState(state: BasicMachineState): void {
    if (state !== this.lastEmitted) {
      this.lastEmitted = state;
      this.mworkBasicState.emit(state);
    }
  }

  private refresh(): void {
    if (this.rafPending || this.screenVersion === this.screen.version) return;
    if (typeof requestAnimationFrame === 'undefined') {
      this.screenVersion = this.screen.version;
      return;
    }
    this.rafPending = true;
    requestAnimationFrame(() => {
      this.rafPending = false;
      this.screenVersion = this.screen.version;
    });
  }

  // ── keyboard ─────────────────────────────────────────────────────────────

  private onKeyDown = (ev: KeyboardEvent): void => {
    const code = keyEventToPetscii(ev);
    if (code === undefined) return;
    ev.preventDefault();
    // Keep handled keys away from global hotkey listeners of the host page
    // (e.g. Storybook binds bare "1"/"2"/"3" and Escape as UI shortcuts).
    ev.stopPropagation();
    if (code === 3) {
      this.interp.requestStop();
    } else {
      this.keys.push(code);
    }
    // Pump synchronously: immediate echo, and fast typing never overflows
    // the authentic 10-byte keyboard buffer.
    clearTimeout(this.pumpTimer);
    this.pump();
  };

  // ── rendering ────────────────────────────────────────────────────────────

  private get palette(): readonly string[] {
    return PALETTES[this.theme] ?? PALETTES.color;
  }

  private renderRow(row: number) {
    const screen = this.screen;
    const pal = this.palette;
    const spans = [];
    let text = '';
    let color = -1;
    let reverse = false;
    const flush = () => {
      if (text !== '') {
        spans.push(
          <span style={reverse ? { 'background-color': pal[color], color: pal[screen.background] } : { color: pal[color] }}>{text}</span>,
        );
      }
      text = '';
    };
    for (let col = 0; col < COLS; col++) {
      const offset = screen.offsetOf(row, col);
      const cellColor = screen.color[offset] & 0x0f;
      const cellReverse = (screen.chars[offset] & 0x80) !== 0;
      if (cellColor !== color || cellReverse !== reverse) {
        flush();
        color = cellColor;
        reverse = cellReverse;
      }
      text += String.fromCodePoint(screen.glyphs[offset]);
    }
    flush();
    return <div class="_row">{spans}</div>;
  }

  render() {
    void this.screenVersion; // re-render trigger
    const screen = this.screen;
    const rows = [];
    for (let row = 0; row < ROWS; row++) rows.push(this.renderRow(row));
    const cursorVisible = this.interp.state !== 'running';
    return (
      <Host
        style={{
          '--c64-border': this.palette[screen.border],
          '--c64-bg': this.palette[screen.background],
          '--c64-cursor': this.palette[screen.currentColor],
        }}
      >
        <div class="_frame">
          <div class="_screen" tabIndex={0} ref={(el) => (this.screenEl = el)} onKeyDown={this.onKeyDown}>
            <div class="_grid">
              {rows}
              {cursorVisible && <div class="_cursor" style={{ left: `calc(${screen.cursorCol} * 1ch)`, top: `calc(${screen.cursorRow} * 1lh)` }}></div>}
            </div>
          </div>
        </div>
        {this.showToolbar && (
          <div class="_toolbar">
            {SCRIPTS.map((script) => (
              <button onClick={() => this.loadScriptAndFocus(script.script)}>{script.name}</button>
            ))}
            <button
              class="_stop"
              onClick={() => {
                this.stop();
                this.screenEl?.focus();
              }}
            >
              STOP
            </button>
            <button class="_exit" onClick={() => this.exit.emit()}>
              EXIT
            </button>
          </div>
        )}
      </Host>
    );
  }
}
