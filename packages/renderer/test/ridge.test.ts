import { describe, expect, it } from 'vitest';

/**
 * A copy of the cross-section in `ridge()` of `film/relief.ts`, without its changes along the fold. Change both together.
 */
function height(x: number, width: number, slope: number, lean: number): number {
  const side = width * (x > 0 ? 1 + lean * 0.7 : 1 - lean * 0.7);
  const crest = 0.15 + 0.1 * width + 0.25 * width * width;
  const d = Math.sqrt(x * x + crest * crest) - crest;
  return slope * width * (1 - 0.49 * lean * lean) * Math.exp(-d / side);
}

const texel = 330 / 4096;
const reach = 6;
/** Steepest slope found on a grid of texels that lies `offset` of a texel beside the crest. */
function steepest(offset: number, width: number, slope: number, lean: number): number {
  const e = 0.02;
  let most = 0;
  for (let i = -Math.ceil((reach * width) / texel); i * texel < reach * width; i++) {
    const x = (i + offset) * texel;
    const s = (height(x + e, width, slope, lean) - height(x - e, width, slope, lean)) / (2 * e);
    most = Math.max(most, Math.abs(s));
  }
  return most;
}

describe('cross-section of a fold', () => {
  const widths = [0.15, 0.6, 2, 6];
  const leans = [-0.8, -0.4, 0, 0.4, 0.8];

  it('has no step at its crest, however far it leans', () => {
    for (const width of widths) {
      for (const lean of leans) {
        expect(height(-1e-9, width, 1, lean)).toBeCloseTo(height(1e-9, width, 1, lean), 6);
      }
    }
  });

  it('leans without gaining slope: what the narrow flank wins, the broad one loses', () => {
    const start = (lean: number, sign: 1 | -1) => {
      // Slope against the distance measured from the rounded crest.
      const side = 2 * (sign > 0 ? 1 + lean * 0.7 : 1 - lean * 0.7);
      return height(0, 2, 0.9, lean) / side;
    };
    for (const lean of leans) expect((start(lean, 1) + start(lean, -1)) / 2).toBeCloseTo(0.9, 6);
  });

  // A step at the crest shows only where a texel happens to fall on it: a line of dots across the sheet.
  it('looks the same wherever the texels fall', () => {
    for (const width of widths) {
      for (const lean of leans) {
        const found = Array.from({ length: 16 }, (_, i) => steepest(i / 16, width, 0.9, lean));
        expect(Math.max(...found) / Math.min(...found)).toBeLessThan(1.35);
      }
    }
  });
});
