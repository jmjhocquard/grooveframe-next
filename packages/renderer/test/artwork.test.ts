import { buildPackage, parseConfig } from '@grooveframe/core/internal';
import { Vector3 } from 'three';
import { describe, expect, it, test } from 'vitest';
import { maskSize, rasterSize } from '../src/assets.js';
import { artworkMatrix, shifted } from '../src/scene.js';

const plain = { fit: 'fill', zoom: 1, x: 0, y: 0, rotation: 0 } as const;

test('the inside pictures of a gatefold run over the fold and meet in the middle of the strip', () => {
  const { config } = parseConfig({ packaging: { type: 'gatefold' } });
  const inside = buildPackage(config).parts.flatMap(({ surfaces }) =>
    surfaces.flatMap(({ surface }) => (surface.kind === 'print' ? [surface] : [])),
  );
  const strip = inside.find(({ seam }) => seam);
  const [left, right] = (['insideLeft', 'insideRight'] as const).map((slot) =>
    inside.find((each) => each.slot === slot && each.picture),
  );
  if (!strip?.seam || !left?.picture || !right?.picture) throw new Error('no fold');
  const picture = artworkMatrix([strip.seam, 312], [1000, 1000], plain);
  const at = (by: number, x: number) => new Vector3(x, 40, 1).applyMatrix3(shifted(picture, by)).x;
  const half = strip.area[0] / 2;
  // Both reach their own edge in the middle of the strip.
  expect(at(strip.seam / 2, 0)).toBeCloseTo(1);
  expect(at(-strip.seam / 2, 0)).toBeCloseTo(0);
  // Where strip and panel touch, they show the same part of the picture.
  expect(at(strip.seam / 2, -half)).toBeCloseTo(at(-left.picture.shift, left.area[0] / 2));
  expect(at(-strip.seam / 2, half)).toBeCloseTo(at(-right.picture.shift, -right.area[0] / 2));
  // The far edges of the panels are the far edges of the pictures.
  expect(at(-left.picture.shift, -left.area[0] / 2)).toBeCloseTo(0);
  expect(at(-right.picture.shift, right.area[0] / 2)).toBeCloseTo(1);
});

describe('rasterSize', () => {
  it('gives a cover more pixels where textures may be large, and stays within the budget', () => {
    expect(rasterSize(100, 100, 4096)).toEqual([3072, 3072]);
    expect(rasterSize(100, 100, 2048)).toEqual([2048, 2048]);
    expect(rasterSize(100, 100, 1024)).toEqual([1024, 1024]);
  });

  it('lets a spine use the longest texture', () => {
    expect(rasterSize(3120, 32, 4096)).toEqual([4096, 42]);
    expect(rasterSize(32, 3120, 2048)).toEqual([21, 2048]);
  });

  it('never exceeds the limit nor drops to nothing', () => {
    for (const limit of [512, 2048, 4096])
      for (const [w, h] of [
        [1, 100_000],
        [2, 1],
        [16, 9],
        [100_000, 1],
      ] as const) {
        const size = rasterSize(w, h, limit);
        expect(Math.max(...size)).toBeLessThanOrEqual(limit);
        expect(Math.min(...size)).toBeGreaterThanOrEqual(1);
        expect(size[0] * size[1]).toBeLessThanOrEqual(3080 ** 2);
      }
  });
});

it('keeps the images for foil, varnish and relief within one size, whatever the shape of the cover', () => {
  expect(maskSize(1)).toEqual([2048, 2048]);
  expect(maskSize(2)).toEqual([2048, 1024]);
  expect(maskSize(0.5)).toEqual([1024, 2048]);
  expect(maskSize(1e-6)).toEqual([1, 2048]);
});
