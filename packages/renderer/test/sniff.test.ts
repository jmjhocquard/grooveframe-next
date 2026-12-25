import { describe, expect, it } from 'vitest';
import { bleed, isOpaque, sniff } from '../src/assets.js';

const bytes = (text: string) => Uint8Array.from(text, (each) => each.charCodeAt(0));

describe('sniff', () => {
  it('knows an SVG behind a declaration, comments and a document type', () => {
    for (const text of [
      '<svg xmlns="http://www.w3.org/2000/svg">',
      '<?xml version="1.0"?>\n<!-- made by hand -->\n<!-- a -- b --><!DOCTYPE svg PUBLIC "x">\n<svg>',
      '\xef\xbb\xbf <!--\n<b>\n--> <svg\n',
    ])
      expect(sniff(bytes(text))).toBe('image/svg+xml');
  });

  it('does not take other markup for an image', () => {
    expect(sniff(bytes('<html><svg>'))).toBeUndefined();
    expect(sniff(bytes('<!-- <svg> -->'))).toBeUndefined();
  });

  it('answers at once for a file of nothing but comments', () => {
    const start = performance.now();
    expect(sniff(bytes('<!---->'.repeat(73)))).toBeUndefined();
    expect(performance.now() - start).toBeLessThan(200);
  });
});

describe('isOpaque', () => {
  /** The head of a PNG of a colour type, with chunks of a name and a length. */
  const png = (type: number, ...chunks: readonly [name: string, length: number][]) => {
    const parts = [new Uint8Array(33)];
    for (const [name, length] of chunks) {
      const chunk = new Uint8Array(12 + length);
      new DataView(chunk.buffer).setUint32(0, length);
      chunk.set(bytes(name), 4);
      parts.push(chunk);
    }
    const head = Uint8Array.from(parts.flatMap((part) => [...part]));
    head.set([0, 0, 0, 13, ...bytes('IHDR')], 8);
    head[25] = type;
    return head.slice(0, 512);
  };

  it('trusts only kinds and colour types without alpha', () => {
    expect(isOpaque('image/jpeg', new Uint8Array(64))).toBe(true);
    const all = [0, 2, 3, 4, 6].map((type) => isOpaque('image/png', png(type, ['IDAT', 20])));
    expect(all).toEqual([true, true, false, false, false]);
    expect(isOpaque('image/webp', png(2, ['IDAT', 20]))).toBe(false);
  });

  it('finds the colour of a PNG that stands for nothing, and does not guess', () => {
    expect(isOpaque('image/png', png(2, ['gAMA', 4], ['IDAT', 20]))).toBe(true);
    expect(isOpaque('image/png', png(2, ['gAMA', 4], ['tRNS', 6], ['IDAT', 20]))).toBe(false);
    // The pixels begin beyond what was read.
    expect(isOpaque('image/png', png(2, ['iCCP', 3000], ['IDAT', 20]))).toBe(false);
    expect(isOpaque('image/png', png(2).slice(0, 30))).toBe(false);
  });
});

describe('bleed', () => {
  const image = (width: number, height: number, at: (x: number, y: number) => readonly number[]) =>
    Uint8ClampedArray.from(
      Array.from({ length: width * height }, (_, i) => at(i % width, Math.floor(i / width))).flat(),
    );

  it('leaves an image without hidden pixels as it is', () => {
    const data = image(7, 5, (x, y) => [x, y, 9, 1]);
    const before = data.slice();
    expect(bleed(data, 7, 5)).toBe(false);
    expect(data).toEqual(before);
  });

  it('gives every hidden pixel a colour from nearby and touches nothing else', () => {
    // Red on the left, a faint blue on the right, nothing in between.
    const [width, height] = [61, 37];
    const data = image(width, height, (x) =>
      x < 10 ? [250, 20, 10, 255] : x > 50 ? [10, 20, 240, 40] : [0, 0, 0, 0],
    );
    const before = data.slice();
    expect(bleed(data, width, height)).toBe(true);
    for (let i = 0; i < data.length; i += 4) {
      const x = (i / 4) % width;
      expect(data[i + 3]).toBe(before[i + 3]);
      if (before[i + 3]) expect([...data.slice(i, i + 3)]).toEqual([...before.slice(i, i + 3)]);
      if (x === 10) expect([...data.slice(i, i + 3)]).toEqual([250, 20, 10]);
      if (x === 50) expect([...data.slice(i, i + 3)]).toEqual([10, 20, 240]);
      expect(data[i + 1]).toBe(20);
    }
  });

  it('copes with an image that shows nothing at all', () => {
    const data = new Uint8ClampedArray(9 * 3 * 4);
    expect(bleed(data, 9, 3)).toBe(true);
    expect(data.every((value) => value === 0)).toBe(true);
  });
});
