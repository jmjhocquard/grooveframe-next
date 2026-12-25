/**
 * Small drawing kit for the demo artwork. Letters become outlines, so a cover looks the same on every machine and no font
 * has to be shipped. All lengths are in a sheet of 1000 units.
 */
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import opentype from 'opentype.js';
import { createRandom, type Random } from '../../packages/core/src/random.ts';

export { createRandom, type Random };

const require = createRequire(import.meta.url);

const FONTS = {
  anton: 'anton/files/anton-latin-400-normal.woff',
  serif: 'instrument-serif/files/instrument-serif-latin-400-normal.woff',
  serifItalic: 'instrument-serif/files/instrument-serif-latin-400-italic.woff',
  bricolage: 'bricolage-grotesque/files/bricolage-grotesque-latin-800-normal.woff',
  bricolageText: 'bricolage-grotesque/files/bricolage-grotesque-latin-500-normal.woff',
  syne: 'syne/files/syne-latin-800-normal.woff',
  syneText: 'syne/files/syne-latin-500-normal.woff',
  mono: 'dm-mono/files/dm-mono-latin-400-normal.woff',
  monoLight: 'dm-mono/files/dm-mono-latin-300-normal.woff',
  fraunces: 'fraunces/files/fraunces-latin-600-normal.woff',
  frauncesItalic: 'fraunces/files/fraunces-latin-400-italic.woff',
  shrikhand: 'shrikhand/files/shrikhand-latin-400-normal.woff',
  jost: 'jost/files/jost-latin-400-normal.woff',
  jostBold: 'jost/files/jost-latin-600-normal.woff',
} as const;
export type FontName = keyof typeof FONTS;

const loaded = new Map<FontName, opentype.Font>();
function font(name: FontName): opentype.Font {
  let found = loaded.get(name);
  if (!found) {
    const file = readFileSync(require.resolve(`@fontsource/${FONTS[name]}`));
    found = opentype.parse(file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength));
    loaded.set(name, found);
  }
  return found;
}

export interface TextOptions {
  readonly fill: string;
  /** Extra space between letters, as a share of the size. */
  readonly spacing?: number;
  readonly align?: 'left' | 'center' | 'right';
  readonly opacity?: number;
  /** Turn about the starting point, in degrees, clockwise. */
  readonly turn?: number;
}

export function textWidth(name: FontName, value: string, size: number, spacing = 0): number {
  return font(name).getAdvanceWidth(value, size, { letterSpacing: spacing }) - spacing * size;
}

/** The largest size at which a text fits a width. */
export const fitText = (name: FontName, value: string, width: number, spacing = 0): number =>
  (width / textWidth(name, value, 100, spacing)) * 100;

export function text(
  name: FontName,
  value: string,
  x: number,
  y: number,
  size: number,
  { fill, spacing = 0, align = 'left', opacity, turn }: TextOptions,
): string {
  const width = textWidth(name, value, size, spacing);
  const left = align === 'left' ? x : align === 'center' ? x - width / 2 : x - width;
  const outline = font(name)
    .getPath(value, left, y, size, { letterSpacing: spacing })
    // The published types describe version 1, which took only a number here.
    .toPathData({ decimalPlaces: 1, flipY: false } as unknown as number);
  return `<path fill="${fill}"${opacity === undefined ? '' : ` opacity="${opacity}"`}${turn ? ` transform="rotate(${turn} ${round(x)} ${round(y)})"` : ''} d="${outline}"/>`;
}

/** Several lines, one below the other. */
export const lines = (
  name: FontName,
  values: readonly string[],
  x: number,
  y: number,
  size: number,
  leading: number,
  options: TextOptions,
): string =>
  values
    .map((value, i) => (value ? text(name, value, x, y + i * size * leading, size, options) : ''))
    .join('');

export const round = (value: number): number => Math.round(value * 10) / 10;

export const rect = (x: number, y: number, w: number, h: number, fill: string, more = ''): string =>
  `<rect x="${round(x)}" y="${round(y)}" width="${round(w)}" height="${round(h)}" fill="${fill}" ${more}/>`;

export const circle = (x: number, y: number, r: number, fill: string, more = ''): string =>
  `<circle cx="${round(x)}" cy="${round(y)}" r="${round(r)}" fill="${fill}" ${more}/>`;

export const path = (d: string, fill: string, more = ''): string => `<path d="${d}" fill="${fill}" ${more}/>`;

export const polygon = (points: readonly (readonly [number, number])[]): string =>
  `M${points.map(([x, y]) => `${round(x)} ${round(y)}`).join('L')}Z`;

export const polyline = (points: readonly (readonly [number, number])[]): string =>
  `M${points.map(([x, y]) => `${round(x)} ${round(y)}`).join('L')}`;

/** A smooth line through points: each piece leaves a point in the direction of its two neighbours (Catmull and Rom). */
export const curve = (points: readonly (readonly [number, number])[]): string => {
  const at = (i: number) => points[Math.min(Math.max(i, 0), points.length - 1)] as readonly [number, number];
  const towards = (
    from: readonly [number, number],
    a: readonly [number, number],
    b: readonly [number, number],
    way: 1 | -1,
  ) => `${round(from[0] + (way * (b[0] - a[0])) / 6)} ${round(from[1] + (way * (b[1] - a[1])) / 6)}`;
  return `M${at(0).map(round).join(' ')}${points
    .slice(1)
    .map(
      (to, i) =>
        `C${towards(at(i), at(i - 1), to, 1)} ${towards(to, at(i), at(i + 2), -1)} ${round(to[0])} ${round(to[1])}`,
    )
    .join('')}`;
};

/** A product code as bars. The digits are invented; no real article has them. */
export function barcode(x: number, y: number, w: number, h: number, digits: string): string {
  const random = createRandom(`barcode ${digits}`);
  let bars = '';
  const unit = (w - 16) / 95;
  for (let at = 0; at < 95; ) {
    const [bar, gap] = [Math.ceil(random.next() * 3), Math.ceil(random.next() * 3)];
    if (at + bar <= 95) bars += rect(x + 8 + at * unit, y + 8, bar * unit, h - 24, '#111');
    at += bar + gap;
  }
  return (
    rect(x, y, w, h, '#fff') +
    bars +
    text('mono', digits, x + w / 2, y + h - 4, 11, { fill: '#111', align: 'center', spacing: 0.12 })
  );
}

export interface SheetOptions {
  readonly title: string;
  readonly width?: number;
  readonly height?: number;
  readonly defs?: string;
}

/** A finished drawing. Its title names the work for people who open the file. */
export const sheet = (
  body: string,
  { title, width = 1000, height = 1000, defs = '' }: SheetOptions,
): string =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${width * 2}" height="${height * 2}" viewBox="0 0 ${width} ${height}"><title>${title}</title>${defs ? `<defs>${defs}</defs>` : ''}${body}</svg>\n`;
