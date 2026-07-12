/** The 16 C64 colors (Pepto palette), indexed 0-15 like the hardware. */
export const C64_PALETTE: readonly string[] = [
  '#000000', // 0 black
  '#ffffff', // 1 white
  '#68372b', // 2 red
  '#70a4b2', // 3 cyan
  '#6f3d86', // 4 purple
  '#588d43', // 5 green
  '#352879', // 6 blue
  '#b8c76f', // 7 yellow
  '#6f4f25', // 8 orange
  '#433900', // 9 brown
  '#9a6759', // 10 light red
  '#444444', // 11 dark grey
  '#6c6c6c', // 12 grey
  '#9ad284', // 13 light green
  '#6c5eb5', // 14 light blue
  '#959595', // 15 light grey
];

/** Monitor look: full color, green phosphor or black-and-white tube. */
export type MonitorTheme = 'color' | 'green' | 'bw';

/** Per-channel tint applied to the luminance of each C64 color. */
const TINTS: Record<Exclude<MonitorTheme, 'color'>, readonly [number, number, number]> = {
  green: [0.16, 1, 0.22], // classic P1 phosphor
  bw: [1, 1, 1],
};

function monochrome(hex: string, tint: readonly [number, number, number]): string {
  const r = parseInt(hex.slice(1, 3), 16);
  const g = parseInt(hex.slice(3, 5), 16);
  const b = parseInt(hex.slice(5, 7), 16);
  const luma = 0.299 * r + 0.587 * g + 0.114 * b;
  const channel = (f: number) =>
    Math.round(Math.min(255, luma * f))
      .toString(16)
      .padStart(2, '0');
  return `#${channel(tint[0])}${channel(tint[1])}${channel(tint[2])}`;
}

/** The 16 hardware colors as seen through each monitor theme. */
export const PALETTES: Record<MonitorTheme, readonly string[]> = {
  color: C64_PALETTE,
  green: C64_PALETTE.map((c) => monochrome(c, TINTS.green)),
  bw: C64_PALETTE.map((c) => monochrome(c, TINTS.bw)),
};
