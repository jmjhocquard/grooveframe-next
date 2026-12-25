import { parseConfig } from '@grooveframe/core';
import { describe, expect, it } from 'vitest';
import { LIGHTINGS, linearColor, studioFor } from '../src/lightings.js';
import { beforeScreen, onScreen, SPILL } from '../src/shoulder.js';

describe('backdrop', () => {
  const codes = (color: string) =>
    onScreen(beforeScreen(linearColor(color))).map((x) =>
      Math.round((x <= 0.0031308 ? 12.92 * x : 1.055 * x ** (1 / 2.4) - 0.055) * 255),
    );
  const read = (color: string) => [1, 3, 5].map((i) => Number.parseInt(color.slice(i, i + 2), 16));

  it('reaches the screen in the exact colour asked for, black and white included', () => {
    const greys = Array.from({ length: 256 }, (_, i) => `#${i.toString(16).padStart(2, '0').repeat(3)}`);
    const colors = ['#ffee00', '#ffffe0', '#ff0000', '#00ffff', '#f7c6d9', '#e8f2ff', '#fffffe', '#f0a020'];
    for (const color of [...greys, ...colors]) expect(codes(color), color).toEqual(read(color));
  });

  it('stays below the light that spills into other colours', () => {
    expect(Math.max(...beforeScreen([1, 1, 0]))).toBeLessThan(SPILL);
  });
});

describe('studioFor', () => {
  const studio = (lighting: object) => studioFor(parseConfig({ lighting }).config);

  it('turns every light about the vertical axis and keeps its height and distance', () => {
    const [still, turned] = [studio({}), studio({ rotation: 90 })];
    still.softboxes.forEach((box, i) => {
      const [x, y, z] = box.position;
      const [tx, ty, tz] = (turned.softboxes[i] as (typeof turned.softboxes)[number]).position;
      expect(ty).toBe(y);
      expect(tx).toBeCloseTo(z);
      expect(tz).toBeCloseTo(-x);
    });
  });

  it('uses the custom lights, and the studio when none are given', () => {
    const box = { position: { x: 1, y: 2, z: 900 }, width: 300, height: 200, color: '#ffffff' };
    expect(studio({ preset: 'custom', softboxes: [box] }).softboxes).toHaveLength(1);
    expect(studio({ preset: 'custom', softboxes: [] }).softboxes).toHaveLength(
      LIGHTINGS.studio.softboxes.length,
    );
  });
});
