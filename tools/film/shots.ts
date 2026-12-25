/**
 * Prints the shots that the film criteria of docs/REFERENCES.md are measured on, for the product page:
 *
 *   node tools/capture.ts product/ <folder> "shots=<this output, url-encoded>"
 *   node tools/film/measure.ts <folder>
 *
 * With `turn` as argument it prints a slow turn for flicker.ts instead; with `turn 2400` the same at twice the size.
 */
interface Options {
  readonly cover?: 'eclipse' | 'signal' | 'paper';
  readonly seed?: number;
  readonly pose?: Record<string, number>;
  readonly film?: boolean;
  readonly color?: string;
}
// The zoom makes the cover fill nine tenths of the frame, which the measured regions rely on.
const shot = (name: string, options: Options = {}, size = 1200, samples = 16) => ({
  name,
  width: size,
  height: size,
  samples,
  config: {
    seed: options.seed ?? 1,
    artwork: { front: { src: `@${options.cover ?? 'eclipse'}` } },
    film: { enabled: options.film ?? true },
    camera: { preset: 'front' },
    pose: { zoom: 1.125, ...options.pose },
    background: { ground: 'none', ...(options.color && { color: options.color }) },
  },
});
const both = (name: string, options: Options = {}) => [
  shot(name, options),
  shot(`${name}-bare`, { ...options, film: false }),
];

const [mode, size = '1200'] = process.argv.slice(2);
const shots =
  mode === 'turn'
    ? [0, 1, 2, 3].map((i) => shot(`turn${i}`, { pose: { yaw: 20 + i * 0.4 } }, Number(size), 1))
    : [
        ...both('front'),
        ...both('front-red', { cover: 'signal', seed: 7 }),
        ...both('front-paper', { cover: 'paper', seed: 3 }),
        ...both('left16', { pose: { yaw: -16 } }),
        ...both('right16', { pose: { yaw: 16 } }),
        ...both('left35', { pose: { yaw: -35 } }),
        ...both('right35', { pose: { yaw: 35 } }),
        ...both('tilt', { pose: { pitch: 22 } }),
        ...both('grazing', { pose: { yaw: 62 } }),
        ...both('on-white', { pose: { yaw: -20 }, color: '#ffffff' }),
        ...both('on-grey', { pose: { yaw: -20 }, color: '#7c7c7c' }),
        ...both('on-black', { pose: { yaw: -20 }, color: '#000000' }),
        shot('front-seed2', { seed: 2 }),
        shot('front-seed3', { seed: 3 }),
        shot('front-seed4', { seed: 4 }),
        shot('corner', { pose: { zoom: 4.2, panX: -118, panY: -118 } }),
        shot('corner-mouth', { cover: 'signal', seed: 7, pose: { zoom: 5, panX: -125, panY: 125 } }),
        shot('red35', { cover: 'signal', seed: 7, pose: { yaw: -35, pitch: 5 } }),
      ];
console.log(JSON.stringify(shots));
