import { describe, expect, it } from 'vitest';
import { covers } from '../src/document/guides.js';

const sleeve = { width: 300, height: 300, round: false };
const label = { width: 100, height: 100, round: true };
const straight = { x: 0, y: 0, rotation: 0 };

describe('covers', () => {
  it('knows an image that ends at the cut from one with bleed', () => {
    expect(covers(sleeve, { width: 300, height: 300 }, straight, 0)).toBe(true);
    expect(covers(sleeve, { width: 300, height: 300 }, straight, 3)).toBe(false);
    expect(covers(sleeve, { width: 306, height: 306 }, straight, 3)).toBe(true);
  });

  it('counts how far the image has been moved, on the right side', () => {
    const wide = { width: 320, height: 306 };
    expect(covers(sleeve, wide, { ...straight, x: 7 / 300 }, 3)).toBe(true);
    expect(covers(sleeve, wide, { ...straight, x: 8 / 300 }, 3)).toBe(false);
    expect(covers(sleeve, wide, { ...straight, y: 1 / 300 }, 3)).toBe(false);
  });

  it('counts the corners of a turned image', () => {
    // At 45 degrees a square covers another one from the square root of 2 on.
    expect(covers(sleeve, { width: 424, height: 424 }, { ...straight, rotation: 45 }, 0)).toBe(false);
    expect(covers(sleeve, { width: 425, height: 425 }, { ...straight, rotation: 45 }, 0)).toBe(true);
    // Turned and moved: the same distance along the image's own axis hurts, along the other one does not.
    const strip = { width: 1000, height: 430 };
    const by = 40 / 300 / Math.SQRT2;
    expect(covers(sleeve, strip, { x: by, y: by, rotation: 45 }, 0)).toBe(true);
    expect(covers(sleeve, strip, { x: by, y: -by, rotation: 45 }, 0)).toBe(false);
  });

  it('measures round surfaces as circles, whichever way the image is turned', () => {
    expect(covers(label, { width: 106, height: 106 }, { ...straight, rotation: 30 }, 3)).toBe(true);
    expect(covers(label, { width: 105, height: 200 }, straight, 3)).toBe(false);
  });
});
