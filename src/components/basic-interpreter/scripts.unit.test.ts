import { describe, expect, it } from 'vitest';

import { SCRIPTS } from './scripts';

describe('demo scripts', () => {
  it('every program name fits the 8-character sidebar budget', () => {
    // The navigation width is sized for exactly 8 PetMe64 glyphs — longer
    // names would be cut off. New demos must respect this limit.
    for (const { name } of SCRIPTS) {
      expect(name.length, `"${name}" exceeds 8 characters`).toBeLessThanOrEqual(8);
    }
  });

  it('program names are unique', () => {
    const names = SCRIPTS.map((s) => s.name);
    expect(new Set(names).size).toBe(names.length);
  });
});
