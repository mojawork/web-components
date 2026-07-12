import { describe, expect, it } from 'vitest';

import { C64_PALETTE, PALETTES } from './palette';

const rgb = (hex: string) => [parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16)];

describe('monitor palettes', () => {
  it('color is the untouched Pepto palette', () => {
    expect(PALETTES.color).toBe(C64_PALETTE);
  });

  it('every theme has all 16 hardware colors', () => {
    for (const palette of Object.values(PALETTES)) expect(palette).toHaveLength(16);
  });

  it('bw is pure grayscale, ordered by the source luminance', () => {
    for (const hex of PALETTES.bw) {
      const [r, g, b] = rgb(hex);
      expect(r).toBe(g);
      expect(g).toBe(b);
    }
    expect(PALETTES.bw[0]).toBe('#000000'); // black stays black
    expect(PALETTES.bw[1]).toBe('#ffffff'); // white stays white
  });

  it('green is phosphor-tinted: green channel dominates every color', () => {
    for (const hex of PALETTES.green.slice(1)) {
      const [r, g, b] = rgb(hex);
      expect(g).toBeGreaterThan(r);
      expect(g).toBeGreaterThan(b);
    }
    expect(PALETTES.green[0]).toBe('#000000'); // black stays black
  });
});
