import { createRandom, type Random } from '@grooveframe/core/internal';
import type { Crease, CreasePoint } from './relief.js';

export interface CreaseOptions {
  /** Outer size of the wrapped package, in millimetres. */
  readonly width: number;
  readonly height: number;
  /** How far the sheet runs past the face, down the sides. */
  readonly wrap: number;
  /** 0: perfectly shrunk, 1: typical retail wrap, 2: badly gathered. */
  readonly amount: number;
  readonly seed: number | string;
  /** Side where the record goes in: +1 for +X. Its film spans the open mouth and gathers more. */
  readonly mouth: 1 | -1;
}

type Point = readonly [number, number];

/** A region where the film is longer than the board below it, and the direction its pleats run. */
interface Excess {
  /** Somewhere to start a pleat. */
  start(random: Random): Point;
  /** Share of the largest excess at a point, 0 to 1. A pleat ends where this falls below its own strength. */
  density(x: number, y: number): number;
  /** Direction of the pleats, as a unit vector. */
  direction(x: number, y: number): Point;
  readonly count: number;
  /** Distance between neighbouring pleats. */
  spacing(x: number, y: number): number;
  readonly longest: number;
  readonly slope: readonly [number, number];
  /** Share of a pleat's length over which it rises at its start and sinks at its end. */
  readonly taper: readonly [number, number];
  /** Pleats run on together at their far end instead of keeping their distance, until this says that they have arrived. */
  gathers?(x: number, y: number, hub: number): boolean;
  /** Its pleats hang from the edge. Many show only from a few millimetres below it, where they have risen far enough. */
  readonly rooted?: true;
  /** Its pleats run out over the edge of the face. One that ends short of it would float like a scratch. */
  readonly reaches?: true;
  /** How far a pleat strays from the direction of its cause, as an angle, and the distance between its turns. */
  readonly veer: readonly [number, number];
  /** Folds here are of very different breadths: the share of its spacing that one takes up. */
  readonly breadth: readonly [number, number];
}

/**
 * Pleats grown along the film's excess.
 *
 * Shrink-wrap buckles where film is left over: beside the sealed edges, around the corners, and across the open mouth.
 * Each cause gives a direction and a density. Pleats are traced along the direction at an even distance from their
 * neighbours (after Jobard and Lefer's evenly spaced streamlines, 1997), so they run together and merge but never cross.
 * Finer pleats of the same causes then fill the space between the first ones.
 */
export function creaseField(options: CreaseOptions): Crease[] {
  if (options.amount <= 0) return [];
  const random = createRandom(options.seed);
  const creases: Crease[] = [];
  const taken = new Neighbours(1.2);
  const place = layout(random, options);
  const causes = [
    ...corners(random, options, place),
    streaks(random, options, place),
    ...edges(random, options, place),
  ];
  for (const [layer, scale] of [
    ['main', 1],
    ['fine', 0.42],
  ] as const) {
    causes.forEach((cause, i) => {
      const stream = random.fork(`${layer}${i}`);
      for (let n = 0; n < cause.count; n++) {
        const crease = trace(cause, stream.fork(String(n)), taken, options, scale);
        if (crease) creases.push(crease);
      }
    });
  }
  creases.push(
    ...welds(random.fork('welds'), options),
    ...pull(random.fork('pull'), options),
    ...specks(random.fork('specks'), options),
  );
  return creases;
}

function trace(
  cause: Excess,
  random: Random,
  taken: Neighbours,
  options: CreaseOptions,
  scale: number,
): Crease | undefined {
  const origin = cause.start(random);
  // Weak pleats need little excess and run far; strong thresholds keep others short.
  const threshold = 0.12 + 0.75 * random.next() ** 1.6;
  if (cause.density(...origin) < threshold) return undefined;
  const room = random.range(0.7, 1.5) * scale;
  const limitX = options.width / 2 + options.wrap * 0.8;
  const limitY = options.height / 2 + options.wrap * 0.8;
  const step = 0.6;
  const longest = cause.longest * Math.exp(random.normal() * 0.45) * (0.4 + 0.6 * scale);
  // Every fold finds its own way round what lies under it. The turns grow with the distance from where it started.
  const turns = noise1(random.fork('veer'), cause.veer[1] * random.range(0.7, 1.5));
  // Pleats that gather do not meet in a point: each runs out somewhere in a hub a few millimetres wide.
  const hub = random.range(0, 5.5);
  const walk = (sign: 1 | -1) => {
    const points: Point[] = [];
    const gathering = sign > 0 && cause.gathers;
    let [x, y] = origin;
    while (points.length * step < longest) {
      const [dx, dy] = cause.direction(x, y);
      const turn = 2 * cause.veer[0] * (turns(sign * points.length * step) - 0.5);
      x += sign * (dx * Math.cos(turn) - dy * Math.sin(turn)) * step;
      y += sign * (dy * Math.cos(turn) + dx * Math.sin(turn)) * step;
      if (Math.abs(x) > limitX || Math.abs(y) > limitY) break;
      if (gathering ? cause.gathers?.(x, y, hub) : cause.density(x, y) < threshold) break;
      if (!gathering && taken.near(x, y, cause.spacing(x, y) * room)) break;
      points.push([x, y]);
    }
    return points;
  };
  if (taken.near(...origin, cause.spacing(...origin) * room)) return undefined;
  const line = [...walk(-1).reverse(), origin, ...walk(1)];
  const from = line[0] as Point;
  const to = line[line.length - 1] as Point;
  const length = Math.hypot(to[0] - from[0], to[1] - from[1]);
  // Flat film stays between the folds, and goes on mirroring what flat film mirrors.
  const [least, most] = cause.breadth;
  const share = least + (most - least) * random.next() ** 1.7;
  const thin = (at: Point) => Math.min(Math.max(cause.spacing(...at) * room * share, 0.09), 1.3);
  // A fold is a stroke. One that found no room to run would only be a dimple.
  if (length < 2 || length < 16 * Math.max(thin(from), thin(to))) return undefined;
  const inside = (at: Point) =>
    Math.min(options.width / 2 - Math.abs(at[0]), options.height / 2 - Math.abs(at[1]));
  // Pleats of an edge hang from it. One that a neighbour cut off from the edge would float in the taut sheet.
  if (cause.rooted && inside(from) > 7) return undefined;
  if (cause.reaches && Math.min(inside(from), inside(to)) > 3) return undefined;
  for (const [x, y] of line) taken.add(x, y);

  // An end is open only where the fold runs on over the edge; anywhere else it sinks back into the sheet.
  const rim = (at: Point) => inside(at) < 2.5;
  // Along an edge most rise slowly out of the taut film and sink again: with broad roots they would look like icicles.
  const [rise, sink] =
    cause.rooted && random.next() < 0.8 ? [random.range(0.2, 0.55), random.range(0.3, 0.6)] : cause.taper;
  const ends = [thin(from) * random.range(0.8, 1.15), thin(to) * random.range(0.8, 1.15)] as const;
  // Every third step is enough for a smooth ribbon.
  const kept = line.filter((_, i) => i % 3 === 0 || i === line.length - 1);
  return {
    path: kept.map(([x, y], i) => [x, y, mix(ends, i / (kept.length - 1))]),
    slope: random.range(...cause.slope) * Math.min(1, 0.6 + 0.4 * options.amount) * (0.6 + 0.4 * scale),
    lean: random.range(-0.8, 0.8),
    broken: random.range(0.1, 0.45),
    phase: random.next(),
    taper: cause.reaches
      ? [rim(from) ? 0 : 0.6, rim(to) ? 0 : 0.6]
      : [rise || (rim(from) ? 0 : 0.35), sink || (rim(to) ? 0 : cause.gathers ? 0.12 : 0.35)],
  };
}

const mix = ([a, b]: readonly [number, number], t: number) => a + (b - a) * t;

/** A shallow bow between two points: `bend` is how far its middle stands off the straight line. */
function bow(from: Point, to: Point, width: readonly [number, number], bend = 0): CreasePoint[] {
  const [dx, dy] = [to[0] - from[0], to[1] - from[1]];
  const length = Math.hypot(dx, dy);
  const steps = bend === 0 ? 1 : 12;
  return Array.from({ length: steps + 1 }, (_, i) => {
    const t = i / steps;
    const off = (bend * 4 * t * (1 - t)) / length;
    return [from[0] + dx * t - dy * off, from[1] + dy * t + dx * off, mix(width, t)];
  });
}

const fade = (distance: number, reach: number) => Math.exp(-((Math.max(distance, 0) / reach) ** 1.5));

/**
 * Where a wrap has its excess. Heat reaches a package unevenly: one edge keeps a dense band of pleats, one side a run of
 * long streaks, one or two corners a fan, and the rest is drawn taut.
 */
interface Layout {
  readonly band: 'top' | 'bottom';
  /** The strongest corner lies at the end of the streaks. */
  readonly corner: readonly [1 | -1, 1 | -1];
  readonly second: readonly [1 | -1, 1 | -1];
}
function layout(random: Random, { mouth }: CreaseOptions): Layout {
  const stream = random.fork('layout');
  const band = stream.next() < 0.75 ? 'top' : 'bottom';
  const up = band === 'top' ? 1 : -1;
  const far = -up as 1 | -1;
  return { band, corner: [mouth, far], second: [stream.next() < 0.5 ? 1 : -1, up] };
}

function edges(random: Random, options: CreaseOptions, { band }: Layout): Excess[] {
  const { width, height, amount, wrap } = options;
  // From an edge's own coordinates (along it, and inwards) to the face.
  const weight = (name: string) => (name === band ? 0.85 : 0.16);
  const frames = [
    {
      name: 'top',
      length: width,
      reach: band === 'top' ? 15 : 6,
      weight: weight('top'),
      out: [0, 1] as Point,
    },
    {
      name: 'bottom',
      length: width,
      reach: band === 'bottom' ? 15 : 6,
      weight: weight('bottom'),
      out: [0, -1] as Point,
    },
    { name: 'mouth', length: height, reach: 7, weight: 0.2, out: [options.mouth, 0] as Point },
    { name: 'spine', length: height, reach: 5, weight: 0.08, out: [-options.mouth, 0] as Point },
  ];
  return frames.map(({ name, length, weight, out, ...frame }) => {
    // Loose film folds more often and further in.
    const reach = frame.reach * (0.45 + 0.55 * amount);
    const stream = random.fork(name);
    // No two edges of a real wrap look alike: one is dense while another is nearly clean.
    const share = Math.min(weight * stream.range(0.7, 1.35) * amount, 1.5);
    const clusters = noise1(stream.fork('clusters'), name === band ? 38 : 34);
    const depth = noise1(stream.fork('depth'), 13);
    const lean = noise1(stream.fork('lean'), 45);
    // The whole band leans one way, as far as the film was dragged along the edge.
    const drag = stream.range(0.17, 0.35) * (stream.next() < 0.5 ? 1 : -1);
    const half = out[0] === 0 ? height / 2 : width / 2;
    const along = (x: number, y: number) => (out[0] === 0 ? x : y);
    const inward = (x: number, y: number) => half - (x * out[0] + y * out[1]);
    return {
      count: Math.round(length * 4.2 * share * (0.45 + 0.55 * amount)),
      // More excess makes more folds, not only longer ones.
      spacing: () => 2.5 / (0.45 + 0.55 * amount),
      longest: 44,
      slope: [0.55, 1.3],
      taper: [0, 0.85],
      rooted: true,
      // Neighbours hang side by side; only the lean of the whole edge drifts.
      veer: [0.11, 14],
      breadth: [0.045, 0.1],
      start(random) {
        const s = random.range(-0.5, 0.5) * length;
        const d = random.next() ** 2 * reach * 2 - Math.min(wrap * 0.5, 1);
        return out[0] === 0 ? [s, out[1] * (half - d)] : [out[0] * (half - d), s];
      },
      density(x, y) {
        const s = along(x, y);
        const local =
          name === band
            ? Math.min(share * (0.06 + 2.4 * clusters(s) ** 2.4), 1)
            : Math.min(1.9 * share * clusters(s) ** 1.4, 1);
        return local * fade(inward(x, y), reach * (0.35 + 2.1 * depth(s) ** 2));
      },
      direction(x, y) {
        const angle = drag + (lean(along(x, y)) - 0.5) * 0.4;
        const c = Math.cos(angle);
        const s = Math.sin(angle);
        return [-out[0] * c - out[1] * s, -out[1] * c + out[0] * s];
      },
    };
  });
}

function corners(random: Random, options: CreaseOptions, { corner, second }: Layout): Excess[] {
  const { width, height, amount } = options;
  const signs = [-1, 1] as const;
  return signs.flatMap((sx) =>
    signs.map((sy) => {
      const stream = random.fork(`corner${sx}${sy}`);
      const is = (at: Layout['corner']) => at[0] === sx && at[1] === sy;
      const strength = amount * stream.range(0.85, 1.15) * (is(corner) ? 1.35 : is(second) ? 0.85 : 0.3);
      // A corner that shrank well keeps a few strokes, as long as elsewhere, and not a small dense star.
      const few = Math.min(strength / (0.6 * amount), 1) ** 2;
      const reach = 31 * Math.max(strength, 0.6 * amount);
      const focus: Point = [
        sx * (width / 2 + options.wrap * stream.range(-0.6, 0.4)),
        sy * (height / 2 + options.wrap * stream.range(-0.6, 0.4)),
      ];
      const fan = noise1(stream.fork('fan'), 0.2);
      const polar = (x: number, y: number) => {
        const dx = sx * (focus[0] - x);
        const dy = sy * (focus[1] - y);
        return { r: Math.hypot(dx, dy), angle: Math.atan2(dy, dx) };
      };
      return {
        count: Math.round(420 * Math.min(strength, 1.8) * few),
        // Pleats converge: they crowd together near the corner.
        spacing: (x, y) => Math.min(0.5 + polar(x, y).r * 0.09, 4.2) / few,
        longest: 100,
        slope: [0.5, 1.25],
        taper: [0.8, 0],
        veer: [0.3, 13],
        breadth: [0.05, 0.16],
        gathers(x, y, hub) {
          const { r, angle } = polar(x, y);
          return r < 0.4 + hub || angle < 0.03 || angle > Math.PI / 2 - 0.03;
        },
        start(random) {
          const angle = random.range(0.06, Math.PI / 2 - 0.06);
          const r = 1.5 + random.next() ** 1.4 * reach * 2;
          return [focus[0] - sx * Math.cos(angle) * r, focus[1] - sy * Math.sin(angle) * r];
        },
        density(x, y) {
          const { r, angle } = polar(x, y);
          if (r < 0.4 || angle < 0.03 || angle > Math.PI / 2 - 0.03) return 0;
          return Math.min(1.4 * strength, 1) * fade(r, reach * (0.35 + 1.6 * fan(angle)));
        },
        direction(x, y) {
          const { r, angle } = polar(x, y);
          const drift = 0.12 * Math.sin(r / 23 + angle * 5);
          return [sx * Math.cos(angle + drift), sy * Math.sin(angle + drift)];
        },
      } satisfies Excess;
    }),
  );
}

/** A run of long, thin streaks at the open mouth, where the film spans a gap. They start at its edge and lean towards the strong corner. */
function streaks(random: Random, options: CreaseOptions, { corner }: Layout): Excess {
  const { width, height, amount } = options;
  const stream = random.fork('span');
  const inset = stream.range(0.015, 0.035) * width;
  const middle = corner[1] * stream.range(0.17, 0.24) * height;
  const half = stream.range(0.18, 0.24) * height;
  const wave = noise1(stream.fork('wave'), 70);
  // From 0 at the far end of the run to 1 at the corner's end.
  const progress = (y: number) => ((y - middle) * corner[1]) / half / 2 + 0.5;
  const centre = (y: number) => width / 2 - inset * (1.25 - 0.5 * progress(y)) - 5 * (wave(y) - 0.5);
  return {
    count: Math.round(900 * Math.min(amount, 1.8)),
    spacing: () => 2 / (0.45 + 0.55 * amount),
    longest: 42,
    // Steep enough for the flanks to mirror a light that stands well to the side.
    slope: [1.05, 1.7],
    taper: [0.4, 0.4],
    reaches: true,
    veer: [0.07, 16],
    breadth: [0.045, 0.1],
    start(random) {
      const y = middle + random.normal() * 0.6 * half;
      return [options.mouth * (centre(y) + random.normal() * 7), y];
    },
    density(x, y) {
      // Thins out towards its ends and sides, unevenly, so that it has no outline.
      const off = (x * options.mouth - centre(y)) / (9 + 9 * wave(x * 4 + 900));
      const along = Math.abs(y - middle) / (half * (0.75 + 0.6 * wave(x * 7 + 400)));
      return Math.min(0.95 * amount, 1) * Math.exp(-off * off - along ** 2.5);
    },
    direction(x, y) {
      // Neighbours run nearly side by side, but not quite: they never grew from one root.
      const angle = 0.5 + 0.12 * (wave(y + 200) - 0.5) + 0.2 * (wave(x * 11 + 1500) - 0.5);
      return [options.mouth * corner[1] * Math.sin(angle), Math.cos(angle)];
    },
  };
}

/**
 * The bag's welds, and what they leave at a corner. An L-shaped seal closes the mouth side and one long side; the
 * welded film shrinks to a narrow, uneven, whitish bead that settles on the edge of the board. Where the welds meet, a
 * tab of film that never shrank lies doubled over the face.
 */
function welds(random: Random, options: CreaseOptions): Crease[] {
  const { width, height, mouth, amount } = options;
  const long = random.next() < 0.5 ? 1 : -1;
  const creases: Crease[] = [];
  const bead = (axis: 0 | 1, side: number, half: number, length: number) => {
    const wobble = noise1(random.fork(`weld${axis}`), 26);
    const settle = random.range(-0.2, 0.9);
    const at = (s: number): Point => {
      const inward = half - settle - 1.1 * wobble(s);
      return axis === 0 ? [side * inward, s] : [s, side * inward];
    };
    const path: CreasePoint[] = [[...at(-length / 2), 0.24]];
    // It thickens and thins every few millimetres, and follows its own wobble closely in between.
    let s = -length / 2;
    while (s < length / 2) {
      const next = Math.min(s + random.range(5, 14), length / 2);
      const before = path[path.length - 1] as CreasePoint;
      const end = random.range(0.16, 0.34);
      for (let i = 1; i <= 4; i++) path.push([...at(s + ((next - s) * i) / 4), mix([before[2], end], i / 4)]);
      s = next;
    }
    creases.push({
      path,
      slope: 0.75,
      lean: 0.2,
      broken: 0.7,
      phase: random.next(),
      taper: [0, 0],
      haze: random.range(0.22, 0.4),
    });
  };
  bead(0, mouth, width / 2, height);
  bead(1, long, height / 2, width);

  // The tab: a small patch of doubled film. Only its creases and a little milkiness show; its rim is pressed flat.
  const length = random.range(8, 14) * Math.min(0.6 + 0.4 * amount, 1.3);
  const depth = random.range(3, 5);
  const corner: Point = [mouth * (width / 2 - 1), long * (height / 2 - 1)];
  const tilt = random.range(-0.12, 0.12);
  const place = (x: number, y: number): Point => [
    corner[0] - mouth * (x * Math.cos(tilt) - y * Math.sin(tilt)),
    corner[1] - long * (y * Math.cos(tilt) + x * Math.sin(tilt)),
  ];
  for (let i = 0; i < 3; i++) {
    const run = length * random.range(0.6, 1);
    const at = depth * random.range(0.2, 0.6);
    creases.push({
      path: bow(
        place(0, at),
        place(run, at + random.range(-0.8, 0.8)),
        [at, at * random.range(0.5, 0.8)],
        random.normal() * 0.6,
      ),
      slope: 0,
      lean: 0,
      broken: 0.5,
      phase: random.next(),
      taper: [0, 0.6],
      haze: 0.04,
    });
  }
  // Its creases crowd in the corner and thin out along the edge. They end where they end: cut off at one length, they
  // would draw a border like that of a pasted tile.
  for (let i = 0; i < 60; i++) {
    const x = random.next() ** 1.9 * 1.5 * length;
    const y = random.range(0.1, depth) * Math.max(1 - (0.6 * x) / length, 0.12);
    const angle = random.normal() * 0.45;
    const run = random.range(1.5, 6) * (1 - (0.4 * x) / length);
    creases.push({
      path: bow(
        place(x, y),
        place(x + Math.cos(angle) * run, Math.max(y + Math.sin(angle) * run, 0)),
        [random.range(0.09, 0.25), random.range(0.09, 0.25)],
        random.normal() * 0.2,
      ),
      slope: random.range(0.3, 0.9) * (1 - (0.45 * x) / length),
      lean: 0,
      broken: 0.8,
      phase: random.next(),
      taper: [0.3, 0.3],
    });
  }
  return creases;
}

/** Faint broad lines of tension running out of the corners. */
function pull(random: Random, options: CreaseOptions): Crease[] {
  return Array.from({ length: Math.round(7 * options.amount) }, () => {
    const sx = random.next() < 0.5 ? -1 : 1;
    const sy = random.next() < 0.5 ? -1 : 1;
    const angle = random.range(0.25, 1.3);
    const start = random.range(10, 40);
    const reach = random.range(70, 190);
    const point = (r: number): Point => [
      sx * (options.width / 2 - Math.cos(angle) * r),
      sy * (options.height / 2 - Math.sin(angle) * r),
    ];
    return {
      path: bow(
        point(start),
        point(reach),
        [random.range(1.2, 2.5), random.range(2.5, 6)],
        random.normal() * 5,
      ),
      slope: random.range(0.012, 0.04),
      lean: random.range(-0.5, 0.5),
      broken: 0.3,
      phase: random.next(),
      taper: [0.4, 0.6],
    };
  });
}

/** Dust and pinprick bubbles under the film. */
function specks(random: Random, options: CreaseOptions): Crease[] {
  return Array.from({ length: Math.round(45 * options.amount) }, () => {
    const x = random.range(-0.49, 0.49) * options.width;
    const y = random.range(-0.49, 0.49) * options.height;
    const angle = random.range(0, Math.PI);
    const size = random.range(0.4, 1.3);
    return {
      path: bow([x, y], [x + Math.cos(angle) * size, y + Math.sin(angle) * size], [0.15, 0.17]),
      slope: random.range(0.08, 0.28),
      lean: 0,
      broken: 0,
      phase: random.next(),
      taper: [0.3, 0.3],
    };
  });
}

/** Smooth noise along a line, 0 to 1. `step` is the distance between its independent values. */
function noise1(random: Random, step: number): (at: number) => number {
  const values = Array.from({ length: 128 }, () => random.next());
  return (at) => {
    const p = at / step + 64;
    const i = Math.floor(p);
    const f = p - i;
    const u = f * f * (3 - 2 * f);
    return (values[i & 127] as number) * (1 - u) + (values[(i + 1) & 127] as number) * u;
  };
}

/** Finds whether any earlier pleat passes within a distance. */
class Neighbours {
  readonly #cells = new Map<number, number[]>();
  readonly #size: number;
  constructor(size: number) {
    this.#size = size;
  }
  #key(i: number, j: number) {
    return (i + 4096) * 8192 + (j + 4096);
  }
  add(x: number, y: number) {
    const key = this.#key(Math.floor(x / this.#size), Math.floor(y / this.#size));
    const cell = this.#cells.get(key);
    if (cell) cell.push(x, y);
    else this.#cells.set(key, [x, y]);
  }
  near(x: number, y: number, distance: number): boolean {
    const reach = Math.ceil(distance / this.#size);
    const ci = Math.floor(x / this.#size);
    const cj = Math.floor(y / this.#size);
    for (let i = ci - reach; i <= ci + reach; i++) {
      for (let j = cj - reach; j <= cj + reach; j++) {
        const cell = this.#cells.get(this.#key(i, j));
        if (!cell) continue;
        for (let k = 0; k < cell.length; k += 2) {
          if (Math.hypot((cell[k] as number) - x, (cell[k + 1] as number) - y) < distance) return true;
        }
      }
    }
    return false;
  }
}
