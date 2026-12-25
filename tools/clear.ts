/**
 * Compares clear vinyl over a printed card with Cycles, facing the camera.
 *
 *   node tools/clear.ts <folder of references> <folder of web captures>...
 *
 * With an even card and a black one, the difference is what the record lets through and the black one what it mirrors. The
 * run-out of each picture is the yardstick, so the brightness of the card itself does not count.
 */
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';

const SIZE = 800;
const SCALE = 317 / 150.8; // pixels per millimetre
const [reference = '', ...webs] = process.argv.slice(2);

function read(path: string): Float32Array {
  const exr = path.endsWith('.exr');
  const raw = execFileSync(
    'ffmpeg',
    ['-v', 'error', '-i', path, '-f', 'rawvideo', '-pix_fmt', exr ? 'gbrpf32le' : 'rgb24', '-'],
    { maxBuffer: 1 << 26 },
  );
  const out = new Float32Array(SIZE * SIZE);
  if (exr) {
    // The planes come as green, blue, red.
    const f = new Float32Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.length));
    const n = SIZE * SIZE;
    for (let i = 0; i < n; i++)
      out[i] = 0.7152 * (f[i] as number) + 0.0722 * (f[i + n] as number) + 0.2126 * (f[i + 2 * n] as number);
    return out;
  }
  const linear = (v: number) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
  for (let i = 0; i < out.length; i++) {
    const [r = 0, g = 0, b = 0] = raw.subarray(i * 3, i * 3 + 3);
    out[i] = 0.2126 * linear(r / 255) + 0.7152 * linear(g / 255) + 0.0722 * linear(b / 255);
  }
  return out;
}

/** Values between two radii, within 15 degrees of the horizontal (side) or the vertical, or all around. */
function zone(image: Float32Array, inner: number, outer: number, where?: 'side' | 'top'): number[] {
  const out: number[] = [];
  for (let y = 0; y < SIZE; y++)
    for (let x = 0; x < SIZE; x++) {
      const [dx, dy] = [x + 0.5 - SIZE / 2, y + 0.5 - SIZE / 2];
      const r = Math.hypot(dx, dy) / SCALE;
      if (r < inner || r > outer) continue;
      const [along, aside] = where === 'top' ? [dy, dx] : [dx, dy];
      if (where && Math.abs(aside) > Math.abs(along) * 0.268) continue;
      out.push(image[y * SIZE + x] as number);
    }
  return out;
}
const mean = (list: number[]) => list.reduce((sum, v) => sum + v, 0) / list.length;
/** Difference between the bright and the dark stripes. */
function swing(list: number[]): number {
  // Averages of the outer fifths: noise in single pixels would widen the extremes.
  const sorted = [...list].sort((a, b) => a - b);
  const fifth = Math.floor(sorted.length / 5);
  return mean(sorted.slice(-fifth)) - mean(sorted.slice(0, fifth));
}
/** Every pixel becomes the mean of a small block, which removes most of the noise of a path tracer. */
function smooth(image: Float32Array): Float32Array {
  const out = new Float32Array(image.length);
  for (let y = 0; y < SIZE; y++)
    for (let x = 0; x < SIZE; x++) {
      let sum = 0;
      let n = 0;
      for (let j = Math.max(y - 4, 0); j <= Math.min(y + 4, SIZE - 1); j++) {
        sum += image[j * SIZE + x] as number;
        n++;
      }
      out[y * SIZE + x] = sum / n;
    }
  return out;
}

const rows: Record<string, Record<string, string>> = {};
for (const [folder, extension] of [
  [reference, 'exr'],
  ...webs.map((web) => [web, 'png'] as const),
] as const) {
  const load = (name: string) => read(join(folder, `${name}.${extension}`));
  const [black, plain, stripes] = [
    load('clear-front.black'),
    load('clear-front.plain'),
    smooth(load('clear-front')),
  ];

  const runOut: [number, number] = extension === 'exr' ? [51.8, 53] : [55, 66];
  const through = mean(zone(plain, ...runOut)) - mean(zone(black, ...runOut));
  const grooves = mean(zone(plain, 105, 135)) - mean(zone(black, 105, 135));
  const f = (v: number) => v.toFixed(3);
  rows[folder] = {
    'grooves / run-out, let through': f(grooves / through),
    'grooves, mirrored / let through': f(mean(zone(black, 105, 135)) / grooves),
    'run-out, mirrored / let through': f(mean(zone(black, ...runOut)) / through),
    'stripes beside / above': f(
      swing(zone(stripes, 105, 135, 'side')) / swing(zone(stripes, 105, 135, 'top')),
    ),
    'stripes above / even card': f(swing(zone(stripes, 105, 135, 'top')) / grooves),
  };
}
console.table(rows);
