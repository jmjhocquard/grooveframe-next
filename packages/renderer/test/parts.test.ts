import { buildPackage, type GrooveframeInput, parseConfig, type Surface } from '@grooveframe/core/internal';
import { describe, expect, it } from 'vitest';
import { insideSticker, partOf, shareSlots } from '../src/scene.js';

const surfaces = (input: GrooveframeInput) =>
  buildPackage(parseConfig(input).config).parts.flatMap((part) =>
    part.surfaces.map(({ surface }) => surface),
  );
const slotAt = (surface: Surface, x: number) => {
  const hit = partOf(surface, x, 0);
  return hit.part === 'print' ? hit.slot : hit.part;
};

describe('partOf', () => {
  it('names the record whose inner sleeve or label it is', () => {
    const own = surfaces({ records: [{}, {}] })
      .filter((each) => each.kind === 'paper' || each.kind === 'label')
      .map((each) => partOf(each, 0, 0))
      .map((hit) => hit.part === 'print' && `${hit.slot} ${hit.record}`);
    expect(new Set(own)).toEqual(
      new Set(
        [0, 1].flatMap((i) => ['innerFront', 'innerBack', 'labelA', 'labelB'].map((slot) => `${slot} ${i}`)),
      ),
    );
  });

  it('tells the face from the half of the spine on the same mesh', () => {
    for (const slot of ['front', 'back']) {
      const face = surfaces({}).find((each) => each.kind === 'print' && each.slot === slot);
      if (face?.kind !== 'print' || !face.spine) throw new Error('no face with a spine');
      const { fold, half, depth } = face.spine;
      expect(slotAt(face, 0)).toBe(slot);
      expect(slotAt(face, half * (fold - 1))).toBe(slot);
      expect(slotAt(face, half * (fold + 0.1))).toBe('spine');
      // Both halves meet in the middle of the spine.
      expect(partOf(face, half * (fold + depth / 2), 0).x).toBeCloseTo(0);
    }
  });

  it('gives each inside panel its part of the strip between them', () => {
    const strip = surfaces({ packaging: { type: 'gatefold' } }).find(
      (each) => each.kind === 'print' && each.seam,
    );
    if (strip?.kind !== 'print' || !strip.seam) throw new Error('no strip');
    const half = strip.area[0] / 2;
    expect(slotAt(strip, 0.1)).toBe('insideRight');
    expect(slotAt(strip, -0.1)).toBe('insideLeft');
    // Both pictures end in the middle of the strip, and cover half of it.
    expect(partOf(strip, 1e-6, 0).x).toBeCloseTo(-strip.seam / 2);
    expect(partOf(strip, -1e-6, 0).x).toBeCloseTo(strip.seam / 2);
    expect(partOf(strip, half, 0).x).toBeCloseTo(half - strip.seam / 2);
  });

  it('names records and their sides', () => {
    const vinyl = surfaces({ records: [{}, {}] }).filter((each) => each.kind === 'vinyl');
    const names = vinyl.map((each) => partOf(each, 100, 0));
    expect(names).toContainEqual({ part: 'vinyl', record: 1, side: 'B', x: 100, y: 0 });
    expect(names).toHaveLength(4);
  });
});

describe('insideSticker', () => {
  const sticker = (input: object) => {
    const [made] = parseConfig({ stickers: [input] }).config.stickers;
    if (!made) throw new Error('no sticker');
    return made;
  };
  it('follows the outline, not the patch around it', () => {
    const circle = sticker({ width: 50 });
    expect(insideSticker(circle, 24.9, 0)).toBe(true);
    expect(insideSticker(circle, 20, 20)).toBe(false);
    const card = sticker({ shape: 'rectangle', width: 60, height: 20, radius: 5 });
    expect(insideSticker(card, 29.9, 0)).toBe(true);
    expect(insideSticker(card, 29.5, 9.5)).toBe(false);
    expect(insideSticker(card, 0, 10.1)).toBe(false);
    expect(insideSticker(sticker({ shape: 'rectangle', width: 60, height: 20, radius: 0 }), 29.9, 9.9)).toBe(
      true,
    );
  });
});

describe('shareSlots', () => {
  it('drops labels and side walls before whole parts, and tells each part its own', () => {
    const slots = [
      { part: 0 },
      { part: 0, minor: true },
      { part: 1 },
      { part: 1 },
      { part: 2, minor: true },
      { part: 3 },
    ];
    const { kept, own } = shareSlots(slots, 5, 5);
    expect(kept.map(({ part }) => part)).toEqual([0, 1, 1, 3, 0]);
    expect(own).toEqual([0b10001, 0b00110, 0, 0b01000, 0]);
  });
});
