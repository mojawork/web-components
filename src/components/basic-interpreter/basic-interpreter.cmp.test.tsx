import { render, h, describe, it, expect, vi } from '@stencil/vitest';

import { PALETTES } from './core/palette';
import { CREDITS_BAS } from './scripts';

// ── Helpers ───────────────────────────────────────────────────────────────

/** The rendered 40×25 screen as text (rows joined with newlines). */
function screenText(root: HTMLElement): string {
  const rows = root.shadowRoot!.querySelectorAll('._row');
  return Array.from(rows)
    .map((row) => (row.textContent ?? '').replace(/\s+$/, ''))
    .join('\n');
}

function screenEl(root: HTMLElement): HTMLElement {
  return root.shadowRoot!.querySelector('._screen')!;
}

/** Dispatch real keydown events (the path the interpreter listens to). */
async function typeLine(root: HTMLElement, line: string) {
  const target = screenEl(root);
  for (const ch of line) {
    target.dispatchEvent(new KeyboardEvent('keydown', { key: ch, bubbles: true }));
  }
  target.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
  await new Promise((r) => setTimeout(r, 0));
}

/** Poll until the predicate holds (the machine is asynchronous by design). */
async function until(predicate: () => boolean, timeoutMs = 4000, debug?: () => string): Promise<void> {
  const start = Date.now();
  for (;;) {
    if (predicate()) return;
    if (Date.now() - start > timeoutMs) {
      throw new Error(`condition not met in time${debug ? `; screen:\n${debug()}` : ''}`);
    }
    await new Promise((r) => setTimeout(r, 20));
  }
}

async function loadAndRun(root: HTMLElement, script: string): Promise<void> {
  for (const line of script.split('\n')) {
    await typeLine(root, line.trim());
  }
  await typeLine(root, 'RUN');
}

const fastProps = { printDelay: 1, loadDelay: 40 };

// ── Boot screen ───────────────────────────────────────────────────────────

describe('mwork-basic-interpreter', () => {
  it('renders the boot screen on the 40x25 grid with a cursor', async () => {
    const { root } = await render(<mwork-basic-interpreter {...fastProps}></mwork-basic-interpreter>);
    await until(() => screenText(root).includes('READY.'));
    const text = screenText(root);
    expect(text).toContain('**** COMMODORE 64 BASIC V2 ****');
    expect(text).toContain('38911 BASIC BYTES FREE');
    expect(root.shadowRoot!.querySelectorAll('._row')).toHaveLength(25);
    expect(root.shadowRoot!.querySelector('._cursor')).toBeTruthy();
  });

  // ── Direct mode via real keyboard events ─────────────────────────────────

  it('executes typed statements at the prompt', async () => {
    const { root } = await render(<mwork-basic-interpreter {...fastProps}></mwork-basic-interpreter>);
    await typeLine(root, 'PRINT 2+3*4');
    await until(() => screenText(root).includes(' 14'), 4000, () => screenText(root));
    expect(screenText(root)).toContain('PRINT 2+3*4'); // echo
  });

  // ── Script: credits.bas typed in and run ────────────────────────────────

  it('credits.bas: prints studio name and instructions', async () => {
    const { root } = await render(<mwork-basic-interpreter {...fastProps}></mwork-basic-interpreter>);
    await loadAndRun(root, CREDITS_BAS);
    await until(() => screenText(root).includes('PRESS RUN TO REPLAY'));
    const text = screenText(root);
    expect(text).toContain('MOJAWORK STUDIOS');
    expect(text).toContain('COMMODORE 64 BASIC V2');
  });

  it('handled keys do not bubble to the host page (global hotkeys stay quiet)', async () => {
    const { root } = await render(<mwork-basic-interpreter {...fastProps}></mwork-basic-interpreter>);
    const seen: string[] = [];
    const spy = (ev: KeyboardEvent) => seen.push(ev.key);
    window.addEventListener('keydown', spy);
    try {
      // "1" is a Storybook focus shortcut — must be swallowed by the screen.
      screenEl(root).dispatchEvent(new KeyboardEvent('keydown', { key: '1', bubbles: true, composed: true }));
      screenEl(root).dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, composed: true }));
      // Unhandled keys (no C64 meaning) keep bubbling, e.g. for accessibility.
      screenEl(root).dispatchEvent(new KeyboardEvent('keydown', { key: 'F1', bubbles: true, composed: true }));
      expect(seen).toEqual(['F1']);
    } finally {
      window.removeEventListener('keydown', spy);
    }
  });

  // ── Monitor themes ───────────────────────────────────────────────────────

  it('theme="green" renders screen and toolbar through the phosphor palette', async () => {
    const { root } = await render(<mwork-basic-interpreter {...fastProps} theme="green"></mwork-basic-interpreter>);
    await until(() => screenText(root).includes('READY.'));
    // The palette vars live on the host, so the frame AND the toolbar inherit them.
    expect(root.style.getPropertyValue('--c64-bg')).toBe(PALETTES.green[6]); // blue background
    expect(root.style.getPropertyValue('--c64-border')).toBe(PALETTES.green[14]); // light blue border
  });

  it('theme="bw" uses grayscale and can switch back to color', async () => {
    const { root } = await render(<mwork-basic-interpreter {...fastProps} theme="bw"></mwork-basic-interpreter>);
    await until(() => screenText(root).includes('READY.'));
    expect(root.style.getPropertyValue('--c64-bg')).toBe(PALETTES.bw[6]);
    (root as HTMLElement & { theme: string }).theme = 'color';
    await until(() => root.style.getPropertyValue('--c64-bg') === PALETTES.color[6]);
  });

  // ── Demo buttons ─────────────────────────────────────────────────────────

  it('loads and auto-runs the Credits script from its button', async () => {
    const { root } = await render(<mwork-basic-interpreter {...fastProps}></mwork-basic-interpreter>);
    const button = Array.from(root.shadowRoot!.querySelectorAll('button')).find((b) => b.textContent!.includes('Credits'))!;
    button.click();
    await until(() => screenText(root).includes('LOADED.'));
    await until(() => screenText(root).includes('MOJAWORK STUDIOS'));
  });

  it(
    'Pacman fills the screen with dots and starts eating',
    async () => {
      const { root } = await render(<mwork-basic-interpreter {...fastProps}></mwork-basic-interpreter>);
      const button = Array.from(root.shadowRoot!.querySelectorAll('button')).find((b) => b.textContent!.includes('Pacman'))!;
      button.click();
      // Fill phase: rows of dots appear.
      await until(() => screenText(root).includes('.'.repeat(40)), 10000);
      // The chomper shows up and visibly eats the first cells (3 jiffies
      // per cell — the full ~50s run is covered by the headless golden test).
      await until(() => screenText(root).includes('●') || screenText(root).includes('○'), 15000);
      await until(() => /^ {3}/.test(screenText(root).split('\n')[0] + '   '), 15000);
    },
    45000,
  );

  // ── src loading & hot reload ─────────────────────────────────────────────

  it('supports loading a script from a URL via the src property', async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, text: () => Promise.resolve('10 PRINT "FROM URL"\n20 END') });
    vi.stubGlobal('fetch', fetchMock);
    try {
      const { root } = await render(<mwork-basic-interpreter {...fastProps} src="fake://script.bas"></mwork-basic-interpreter>);
      await until(() => screenText(root).includes('FROM URL'));
      expect(fetchMock).toHaveBeenCalledWith('fake://script.bas');
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('hot-reloads when the src content changes', async () => {
    let script = '10 PRINT "VERSION ONE"\n20 END';
    const fetchMock = vi.fn().mockImplementation(() => Promise.resolve({ ok: true, text: () => Promise.resolve(script) }));
    vi.stubGlobal('fetch', fetchMock);
    try {
      const { root } = await render(
        <mwork-basic-interpreter {...fastProps} src="fake://script.bas" hotReload={true} pollingIntervalMs={25}></mwork-basic-interpreter>,
      );
      await until(() => screenText(root).includes('VERSION ONE'));
      script = '10 PRINT "VERSION TWO"\n20 END';
      await until(() => screenText(root).includes('HOT RELOADED.'));
      await until(() => screenText(root).includes('VERSION TWO'));
    } finally {
      vi.unstubAllGlobals();
    }
  });

  // ── STOP / interruption ──────────────────────────────────────────────────

  it('the STOP button breaks an endless loop', async () => {
    const { root } = await render(<mwork-basic-interpreter {...fastProps}></mwork-basic-interpreter>);
    await typeLine(root, '10 GOTO 10');
    await typeLine(root, 'RUN');
    await new Promise((r) => setTimeout(r, 50));
    const stop = Array.from(root.shadowRoot!.querySelectorAll('button')).find((b) => b.textContent!.includes('STOP'))!;
    stop.click();
    await until(() => screenText(root).includes('BREAK IN 10'));
  });

  it('loading a new script stops the running one', async () => {
    const { root } = await render(<mwork-basic-interpreter {...fastProps}></mwork-basic-interpreter>);
    await typeLine(root, '10 GOTO 10');
    await typeLine(root, 'RUN');
    await new Promise((r) => setTimeout(r, 50));
    const button = Array.from(root.shadowRoot!.querySelectorAll('button')).find((b) => b.textContent!.includes('Credits'))!;
    button.click();
    await until(() => screenText(root).includes('LOADED.'));
  });

  it('show-toolbar={false} hides the button bar', async () => {
    const { root } = await render(<mwork-basic-interpreter {...fastProps} showToolbar={false}></mwork-basic-interpreter>);
    await until(() => screenText(root).includes('READY.'));
    expect(root.shadowRoot!.querySelector('._toolbar')).toBeNull();
  });

  it('the EXIT button emits the exit event for the embedding app', async () => {
    const { root } = await render(<mwork-basic-interpreter {...fastProps}></mwork-basic-interpreter>);
    let received = false;
    root.addEventListener('exit', () => (received = true));
    const exit = Array.from(root.shadowRoot!.querySelectorAll('button')).find((b) => b.textContent!.includes('EXIT'))!;
    exit.click();
    await until(() => received);
  });

  // ── INPUT via real keyboard ──────────────────────────────────────────────

  it('INPUT reads typed values into variables', async () => {
    const { root } = await render(<mwork-basic-interpreter {...fastProps}></mwork-basic-interpreter>);
    await typeLine(root, '10 INPUT "NAME";N$');
    await typeLine(root, '20 PRINT "HELLO ";N$');
    await typeLine(root, 'RUN');
    await until(() => screenText(root).includes('NAME?'));
    await typeLine(root, 'MOJA');
    await until(() => screenText(root).includes('HELLO MOJA'));
  });

  // ── POKE 53280 changes the visible border ────────────────────────────────

  it('POKE 53280 updates the border custom property', async () => {
    const { root } = await render(<mwork-basic-interpreter {...fastProps}></mwork-basic-interpreter>);
    await typeLine(root, 'POKE 53280,0');
    await until(() => root.style.getPropertyValue('--c64-border') === '#000000');
  });

  // ── LOAD/SAVE via localStorage ───────────────────────────────────────────

  it('SAVE and LOAD round-trip through localStorage', async () => {
    localStorage.removeItem('mwork-c64:T');
    const { root } = await render(<mwork-basic-interpreter {...fastProps}></mwork-basic-interpreter>);
    await typeLine(root, '10 PRINT "PERSISTED"');
    await typeLine(root, 'SAVE "T"');
    await until(() => screenText(root).includes('SAVING T'));
    expect(localStorage.getItem('mwork-c64:T')).toContain('PRINT "PERSISTED"');
    await typeLine(root, 'NEW');
    await typeLine(root, 'LOAD "T"');
    await until(() => screenText(root).includes('LOADING'));
    await typeLine(root, 'RUN');
    await until(() => screenText(root).includes('PERSISTED'));
  });
});
