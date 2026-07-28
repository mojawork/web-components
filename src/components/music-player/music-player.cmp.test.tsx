import { render, h, describe, it, expect } from '@stencil/vitest';

// ── Helpers ───────────────────────────────────────────────────────────────

/** Poll until the predicate holds (metadata parsing is asynchronous). */
async function until(predicate: () => boolean, timeoutMs = 4000): Promise<void> {
  const start = Date.now();
  for (;;) {
    if (predicate()) return;
    if (Date.now() - start > timeoutMs) throw new Error('condition not met in time');
    await new Promise((r) => setTimeout(r, 20));
  }
}

function shadow(root: HTMLElement): ShadowRoot {
  return root.shadowRoot!;
}

function trackButtons(root: HTMLElement): HTMLButtonElement[] {
  return Array.from(shadow(root).querySelectorAll('button._track'));
}

function controlButton(root: HTMLElement, label: string): HTMLButtonElement {
  const button = Array.from(shadow(root).querySelectorAll('._controls button')).find(
    (candidate) => candidate.textContent?.trim() === label,
  );
  if (!button) throw new Error(`control button "${label}" not found`);
  return button as HTMLButtonElement;
}

function audioEl(root: HTMLElement): HTMLAudioElement {
  return shadow(root).querySelector('audio')!;
}

/**
 * A minimal but valid MP3: an ID3v2.3 tag with a TIT2 (title) frame followed
 * by three silent MPEG-1 Layer III frame headers (128 kbps / 44.1 kHz).
 */
function makeMp3(title: string): Uint8Array {
  const encoder = new TextEncoder();
  const titleBytes = encoder.encode(title);

  const frameContent = new Uint8Array(1 + titleBytes.length); // 0x00 = ISO-8859-1 encoding
  frameContent.set(titleBytes, 1);
  const frame = new Uint8Array(10 + frameContent.length);
  frame.set(encoder.encode('TIT2'), 0);
  new DataView(frame.buffer).setUint32(4, frameContent.length); // ID3v2.3: plain 32-bit frame size
  frame.set(frameContent, 10);

  const header = new Uint8Array(10);
  header.set(encoder.encode('ID3'), 0);
  header[3] = 3; // ID3v2.3
  const tagSize = frame.length;
  header[6] = (tagSize >> 21) & 0x7f; // syncsafe tag size
  header[7] = (tagSize >> 14) & 0x7f;
  header[8] = (tagSize >> 7) & 0x7f;
  header[9] = tagSize & 0x7f;

  const frameLength = 417; // 144 * 128000 / 44100
  const audioFrames = new Uint8Array(frameLength * 3);
  for (let i = 0; i < 3; i++) {
    audioFrames.set([0xff, 0xfb, 0x90, 0x00], i * frameLength);
  }

  const out = new Uint8Array(header.length + frame.length + audioFrames.length);
  out.set(header, 0);
  out.set(frame, header.length);
  out.set(audioFrames, header.length + frame.length);
  return out;
}

function mp3Url(title: string): string {
  return URL.createObjectURL(new Blob([makeMp3(title)], { type: 'audio/mpeg' }));
}

// ── Tests ─────────────────────────────────────────────────────────────────

describe('mwork-music-player', () => {
  it('renders the playlist from a JSON attribute and starts on the first track', async () => {
    const tracks = [mp3Url('One'), mp3Url('Two'), mp3Url('Three')];
    const { root } = await render(<mwork-music-player tracks={JSON.stringify(tracks)}></mwork-music-player>);

    const buttons = trackButtons(root);
    expect(buttons).toHaveLength(3);
    expect(buttons[0].classList.contains('active')).toBe(true);
    expect(audioEl(root).src).toBe(tracks[0]);
    expect(controlButton(root, 'prev').disabled).toBe(true);
    expect(controlButton(root, 'next').disabled).toBe(false);
  });

  it('navigates with next/prev and disables next on the last track', async () => {
    const tracks = [mp3Url('One'), mp3Url('Two')];
    const { root } = await render(<mwork-music-player tracks={JSON.stringify(tracks)}></mwork-music-player>);

    controlButton(root, 'next').click();
    await until(() => trackButtons(root)[1].classList.contains('active'));
    expect(audioEl(root).src).toBe(tracks[1]);
    expect(controlButton(root, 'next').disabled).toBe(true);
    expect(controlButton(root, 'prev').disabled).toBe(false);

    controlButton(root, 'prev').click();
    await until(() => trackButtons(root)[0].classList.contains('active'));
    expect(audioEl(root).src).toBe(tracks[0]);
  });

  it('selects a track via its playlist button', async () => {
    const tracks = [mp3Url('One'), mp3Url('Two'), mp3Url('Three')];
    const { root } = await render(<mwork-music-player tracks={JSON.stringify(tracks)}></mwork-music-player>);

    trackButtons(root)[2].click();
    await until(() => trackButtons(root)[2].classList.contains('active'));
    expect(audioEl(root).src).toBe(tracks[2]);
    expect(controlButton(root, 'next').disabled).toBe(true);
  });

  it('hides the track list for a single track and disables everything when empty', async () => {
    const single = await render(<mwork-music-player tracks={JSON.stringify([mp3Url('Solo')])}></mwork-music-player>);
    expect(trackButtons(single.root)).toHaveLength(0);

    const empty = await render(<mwork-music-player></mwork-music-player>);
    for (const label of ['prev', 'next', 'play', 'pause']) {
      expect(controlButton(empty.root, label).disabled).toBe(true);
    }
    expect(shadow(empty.root).querySelector('._meta')).toBeNull();
  });

  it('parses and displays the ID3 metadata of the active track', async () => {
    const { root } = await render(
      <mwork-music-player tracks={JSON.stringify([mp3Url('Hello Meta')])}></mwork-music-player>,
    );

    await until(() => (shadow(root).querySelector('._meta')?.textContent ?? '').includes('Hello Meta'));
    const metaText = shadow(root).querySelector('._meta')!.textContent!;
    expect(metaText).toContain('Track title');
    expect(metaText).toContain('MPEG'); // format section is rendered too
  });

  it('updates metadata when changing the track', async () => {
    const tracks = [mp3Url('First Song'), mp3Url('Second Song')];
    const { root } = await render(<mwork-music-player tracks={JSON.stringify(tracks)}></mwork-music-player>);
    await until(() => (shadow(root).querySelector('._meta')?.textContent ?? '').includes('First Song'));

    controlButton(root, 'next').click();
    await until(() => (shadow(root).querySelector('._meta')?.textContent ?? '').includes('Second Song'));
  });

  it('shows an error message when the track cannot be parsed', async () => {
    const broken = URL.createObjectURL(new Blob([new TextEncoder().encode('not an mp3')]));
    const { root } = await render(<mwork-music-player tracks={JSON.stringify([broken])}></mwork-music-player>);

    await until(() => shadow(root).querySelector('._error') !== null);
    expect(shadow(root).querySelector('._error')!.textContent!.length).toBeGreaterThan(0);
  });

  it('hides the metadata section when showMeta is false', async () => {
    const { root } = await render(
      <mwork-music-player tracks={JSON.stringify([mp3Url('Quiet')])} showMeta={false}></mwork-music-player>,
    );
    expect(shadow(root).querySelector('._meta')).toBeNull();
  });

  it('reloads the playlist when the tracks property changes', async () => {
    const { root } = await render(<mwork-music-player></mwork-music-player>);
    const tracks = [mp3Url('A'), mp3Url('B')];

    (root as HTMLElement & { tracks: string[] }).tracks = tracks;
    await until(() => trackButtons(root).length === 2);
    expect(audioEl(root).src).toBe(tracks[0]);
  });
});
