/**
 * Measures the film criteria of docs/REFERENCES.md on a capture folder made with the shot names below.
 *
 *   node tools/film/measure.ts <folder>
 */
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';

const folder = process.argv[2] ?? '.';
const size = 1200;
const images = new Map<string, Float32Array>();

/** Linear luminance of a capture. */
function luminance(name: string): Float32Array {
  const known = images.get(name);
  if (known) return known;
  const raw = execFileSync(
    'ffmpeg',
    ['-v', 'error', '-i', join(folder, `${name}.png`), '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'],
    {
      maxBuffer: 1 << 26,
    },
  );
  if (raw.length !== size * size * 3) throw new Error(`${name}: unexpected size`);
  const linear = (v: number) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
  const out = new Float32Array(size * size);
  for (let i = 0; i < out.length; i++) {
    const [r = 0, g = 0, b = 0] = [raw[i * 3], raw[i * 3 + 1], raw[i * 3 + 2]].map((v) =>
      linear((v ?? 0) / 255),
    );
    out[i] = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  }
  images.set(name, out);
  return out;
}

const at = (image: Float32Array, x: number, y: number) => image[y * size + x] as number;
function region(x0: number, x1: number, y0: number, y1: number, visit: (x: number, y: number) => void) {
  for (let y = Math.round(y0 * size); y < y1 * size; y++)
    for (let x = Math.round(x0 * size); x < x1 * size; x++) visit(x, y);
}
/** Share of a region where the film adds a clear glint. */
function glints(shot: string, area: [number, number, number, number] = [0, 1, 0, 1], bare = `${shot}-bare`) {
  const on = luminance(shot);
  const off = luminance(bare);
  let lit = 0;
  let all = 0;
  region(...area, (x, y) => {
    all++;
    if (at(on, x, y) - at(off, x, y) > 0.12) lit++;
  });
  return lit / all;
}
const percent = (value: number) => `${(value * 100).toFixed(2)} %`;

for (const shot of ['front', 'front-red', 'front-paper']) {
  let on = 0;
  let off = 0;
  region(0.2, 0.8, 0.2, 0.8, (x, y) => {
    on += at(luminance(shot), x, y);
    off += at(luminance(`${shot}-bare`), x, y);
  });
  console.log(`F1 ${shot}: centre changes by ${percent(on / off - 1)}`);
}
// The cover fills 0.05 to 0.95 of the front view.
const places: Record<string, [number, number, number, number]> = {
  top: [0.2, 0.8, 0.055, 0.13],
  bottom: [0.2, 0.8, 0.87, 0.945],
  mouth: [0.87, 0.945, 0.2, 0.8],
  spine: [0.055, 0.13, 0.2, 0.8],
  'top left': [0.055, 0.16, 0.055, 0.16],
  'top right': [0.84, 0.945, 0.055, 0.16],
  'bottom left': [0.055, 0.16, 0.84, 0.945],
  'bottom right': [0.84, 0.945, 0.84, 0.945],
};
/** A place counts once glints fill this share of it: about one stroke five pixels wide and fifty long. */
const LIT = 0.005;
for (const shot of ['front', 'front-seed2', 'front-seed3', 'front-seed4']) {
  const shares = Object.entries(places).map(
    ([place, area]) => [place, glints(shot, area, 'front-bare')] as const,
  );
  const count = (corners: boolean) =>
    shares.filter(([place, share]) => place.includes(' ') === corners && share >= LIT).length;
  const [edges, corners] = [count(false), count(true)];
  console.log(
    `F2 ${shot}: ${edges} edges and ${corners} corners, ${edges >= 2 && corners >= 2 ? 'passes' : 'FAILS'} (${shares
      .map(([place, share]) => `${place} ${percent(share)}`)
      .join(', ')})`,
  );
}
for (const angle of ['16', '35']) {
  const [l, r] = [glints(`left${angle}`), glints(`right${angle}`)];
  console.log(`F3 ${angle} deg: left ${percent(l)}, right ${percent(r)}, ratio ${(l / r).toFixed(2)}`);
}
const bares = ['on-white', 'on-grey', 'on-black'].map((shot) => {
  const image = luminance(`${shot}-bare`);
  return [image, at(image, 2, 2)] as const;
});
for (const shot of ['on-white', 'on-grey', 'on-black']) {
  // Outside the bare silhouette nothing may differ from the background by more than the film's own thickness (1 px).
  const on = luminance(shot);
  const background = at(luminance(`${shot}-bare`), 2, 2);
  let worst = 0;
  region(0.01, 0.99, 0.01, 0.99, (x, y) => {
    for (const [dx, dy] of [
      [0, 0],
      [2, 0],
      [-2, 0],
      [0, 2],
      [0, -2],
    ] as const) {
      // Outside is where every backdrop shows. On one alone, a sheen of the same grey would pass for it.
      if (bares.some(([bare, tone]) => Math.abs(at(bare, x + dx, y + dy) - tone) > 0.004)) return;
    }
    worst = Math.max(worst, Math.abs(at(on, x, y) - background));
  });
  console.log(`F4 ${shot}: largest difference outside the silhouette ${worst.toFixed(4)}`);
}
for (const shot of ['left16', 'right16', 'left35', 'right35', 'tilt', 'grazing']) {
  const on = luminance(shot);
  const off = luminance(`${shot}-bare`);
  let widest = 0;
  for (let y = 0; y < size; y += 3) {
    let run = 0;
    for (let x = 0; x < size; x++) {
      run = at(on, x, y) > 0.95 && at(off, x, y) < 0.9 ? run + 1 : 0;
      widest = Math.max(widest, run);
    }
  }
  console.log(`F6 ${shot}: widest clipped reflection ${percent(widest / (size * 0.85))} of a cover`);
}
let same = 0;
let either = 0;
region(0.05, 0.95, 0.05, 0.95, (x, y) => {
  const a = at(luminance('front'), x, y) - at(luminance('front-bare'), x, y) > 0.12;
  const b = at(luminance('front-seed2'), x, y) - at(luminance('front-bare'), x, y) > 0.12;
  if (a || b) either++;
  if (a && b) same++;
});
console.log(`F7 two seeds share ${percent(same / either)} of their glints`);
