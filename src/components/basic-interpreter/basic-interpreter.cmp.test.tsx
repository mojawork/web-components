import { render, h, describe, it, expect, vi } from '@stencil/vitest';

// ── Inline script contents (mirrors basic-scripts/*.bas) ──────────────────

const CREDITS_BAS = `
10 PRINT CHR$(147)
20 PRINT "================================"
30 PRINT ""
40 PRINT "  PRODUCED BY"
50 PRINT ""
60 PRINT "  MOJAWORK STUDIOS"
70 PRINT ""
80 PRINT "  PROGRAMMED IN"
90 PRINT "  COMMODORE 64 BASIC V2"
100 PRINT ""
110 PRINT "================================"
120 PRINT ""
130 PRINT "  PRESS RUN TO REPLAY"
140 END
`.trim();

// ── Helpers ───────────────────────────────────────────────────────────────

async function typeLine(root: HTMLElement, line: string) {
  const textarea = root.shadowRoot!.querySelector('textarea')!;
  textarea.value = line;
  textarea.dispatchEvent(new Event('input'));
  textarea.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
  await new Promise(r => setTimeout(r, 0));
}

async function loadAndRun(root: HTMLElement, script: string): Promise<string> {
  const textarea = root.shadowRoot!.querySelector('textarea')!;
  for (const line of script.split('\n')) {
    await typeLine(root, line.trim());
  }
  await typeLine(root, 'RUN');
  // Wait a bit more for state updates
  await new Promise(r => setTimeout(r, 100));
  return textarea.value;
}

// ── Boot screen ───────────────────────────────────────────────────────────

describe('mwork-basic-interpreter', () => {
  it('renders with initial boot screen', async () => {
    const { root } = await render(<mwork-basic-interpreter printDelay={0} loadDelay={0}></mwork-basic-interpreter>);
    const textarea = root.shadowRoot.querySelector('textarea');
    expect(textarea.value).toContain('**** COMMODORE 64 BASIC V2 ****');
    expect(textarea.value).toContain('38911 BASIC BYTES FREE');
    expect(textarea.value).toContain('READY.');
  });

  // ── Script: credits.bas ─────────────────────────────────────────────────

  it('credits.bas: prints studio name and instructions', async () => {
    const { root } = await render(<mwork-basic-interpreter printDelay={0} loadDelay={0}></mwork-basic-interpreter>);
    const output = await loadAndRun(root, CREDITS_BAS);
    expect(output).toContain('MOJAWORK STUDIOS');
    expect(output).toContain('COMMODORE 64 BASIC V2');
    expect(output).toContain('PRESS RUN TO REPLAY');
  });

  // ── Buttons ─────────────────────────────────────────────────────────────

  it('loads the Credits script when the Credits button is clicked and runs it', async () => {
    const { root } = await render(<mwork-basic-interpreter printDelay={0} loadDelay={100}></mwork-basic-interpreter>);
    const creditsButton = Array.from(root.shadowRoot!.querySelectorAll('button'))
      .find(b => b.textContent?.includes('Credits'));

    expect(creditsButton).toBeTruthy();
    creditsButton!.click();

    // Wait for LIST
    await new Promise(r => setTimeout(r, 50));
    const textarea = root.shadowRoot!.querySelector('textarea')!;
    expect(textarea.value).toContain('MOJAWORK STUDIOS');
    expect(textarea.value).toContain('LOADED SCRIPT.');
    expect(textarea.value).toContain('LIST');

    // Wait for RUN
    await new Promise(r => setTimeout(r, 150));
    expect(textarea.value).toContain('RUN');
    expect(textarea.value).toContain('PRESS RUN TO REPLAY');
  });

  it('loads the Pacman script when the Pacman button is clicked and runs it', async () => {
    const { root } = await render(<mwork-basic-interpreter printDelay={0} loadDelay={100}></mwork-basic-interpreter>);
    const pacmanButton = Array.from(root.shadowRoot!.querySelectorAll('button'))
      .find(b => b.textContent?.includes('Pacman'));

    expect(pacmanButton).toBeTruthy();
    pacmanButton!.click();

    // Verify script is loaded
    await new Promise(r => setTimeout(r, 600));
    const textarea = root.shadowRoot!.querySelector('textarea')!;
    expect(textarea.value).toContain('RUN');
    // We expect 'ᗧ' AND '•' from the pacman figure script
    expect(textarea.value).toContain('ᗧ');
    expect(textarea.value).toContain('•');
  });

  it('supports loading a script from a URL via src property', async () => {
    // Mock fetch
    const mockScript = '10 PRINT "FROM URL"\n20 END';
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
      ok: true,
      text: async () => mockScript,
    }));

    const { root } = await render(<mwork-basic-interpreter src="test.bas" printDelay={0} loadDelay={0}></mwork-basic-interpreter>);

    // Wait for fetch and load
    await new Promise(r => setTimeout(r, 50));

    const textarea = root.shadowRoot!.querySelector('textarea')!;
    expect(textarea.value).toContain('FROM URL');
    expect(textarea.value).toContain('LOADED SCRIPT.');

    vi.unstubAllGlobals();
  });

  it('performs hot reload when src content changes', async () => {
    // Mock fetch with changing content
    let callCount = 0;
    vi.stubGlobal('fetch', vi.fn().mockImplementation(() => {
      callCount++;
      const script = callCount === 1 ? '10 PRINT "VERSION 1"' : '10 PRINT "VERSION 2"';
      return Promise.resolve({
        ok: true,
        text: async () => script,
      });
    }));

    const { root } = await render(
      <mwork-basic-interpreter
        src="test.bas"
        hotReload={true}
        pollingIntervalMs={10}
        printDelay={0}
        loadDelay={0}
      ></mwork-basic-interpreter>
    );

    // Initial load
    await new Promise(r => setTimeout(r, 50));
    const textarea = root.shadowRoot!.querySelector('textarea')!;
    expect(textarea.value).toContain('VERSION 1');
    expect(textarea.value).toContain('LOADED SCRIPT.');

    // Wait for polling to trigger second load
    await new Promise(r => setTimeout(r, 50));
    expect(textarea.value).toContain('VERSION 2');
    expect(textarea.value).toContain('HOT RELOADED SCRIPT.');

    vi.unstubAllGlobals();
  });

  it('stops a running script when a new script is loaded', async () => {
    // We use a small printDelay to allow it to run in the background
    const { root } = await render(<mwork-basic-interpreter printDelay={10} loadDelay={0}></mwork-basic-interpreter>);

    const pacmanButton = Array.from(root.shadowRoot!.querySelectorAll('button'))
      .find(b => b.textContent?.includes('Pacman'));
    const creditsButton = Array.from(root.shadowRoot!.querySelectorAll('button'))
      .find(b => b.textContent?.includes('Credits'));

    // Start Pacman
    pacmanButton!.click();

    // Wait for it to start printing
    await new Promise(r => setTimeout(r, 200));
    const textarea = root.shadowRoot!.querySelector('textarea')!;
    expect(textarea.value).toContain('ᗧ');

    // Now load Credits
    creditsButton!.click();

    // Wait for the stop and load
    await new Promise(r => setTimeout(r, 300));

    const finalOutput = textarea.value;
    expect(finalOutput).toContain('MOJAWORK STUDIOS');
    expect(finalOutput).toContain('READY.');

    // Wait longer to see if Pacman continues
    await new Promise(r => setTimeout(r, 200));
    const finalOutput2 = textarea.value;
    const readyIdx = finalOutput2.lastIndexOf('READY.');
    const afterReady = finalOutput2.slice(readyIdx);
    expect(afterReady).not.toContain('ᗧ');
  });
});
