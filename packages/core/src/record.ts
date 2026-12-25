import type { MeshData } from './mesh.js';
import { createRandom } from './random.js';

export type RecordSize = 7 | 10 | 12;

/** Typical dimensions in millimetres. Sources and tolerances: docs/REFERENCES.md. Radii, except thicknesses. */
export interface RecordDimensions {
  readonly radius: number;
  readonly hole: number;
  readonly label: number;
  /** Outer radius of the raised area that carries the label. */
  readonly raised: number;
  readonly firstGroove: number;
  readonly lastGroove: number;
  readonly lockedGroove: number;
  /** Radius of the crest of the rim bead. 0 when the record is flat to the edge. */
  readonly bead: number;
  readonly labelThickness: number;
  readonly grooveThickness: number;
}

export interface RecordOptions {
  readonly size: RecordSize;
  /** 'heavy' stands for 180 g pressings. */
  readonly weight?: 'standard' | 'heavy';
  /** 7 inch only: the 38 mm jukebox hole. */
  readonly largeHole?: boolean;
}

export function recordDimensions({
  size,
  weight = 'standard',
  largeHole = false,
}: RecordOptions): RecordDimensions {
  const hole = size === 7 && largeHole ? 38.2 / 2 : 7.24 / 2;
  const groove = weight === 'heavy' ? 1.6 : 1.1;
  switch (size) {
    case 7:
      return {
        radius: 174.6 / 2,
        hole,
        label: 84 / 2,
        raised: 90 / 2,
        firstGroove: 168.3 / 2,
        lastGroove: 108 / 2,
        lockedGroove: 98.4 / 2,
        bead: 0,
        labelThickness: Math.max(2.1, groove + 0.6),
        grooveThickness: groove,
      };
    case 10:
      return {
        radius: 250.8 / 2,
        hole,
        label: 100 / 2,
        raised: 101.6 / 2,
        firstGroove: 241.3 / 2,
        lastGroove: 120.6 / 2,
        lockedGroove: 106.4 / 2,
        bead: 246.9 / 2,
        labelThickness: Math.max(1.9, groove + 0.6),
        grooveThickness: groove,
      };
    case 12:
      return {
        radius: 301.6 / 2,
        hole,
        label: 100 / 2,
        raised: 101.6 / 2,
        firstGroove: 292.1 / 2,
        lastGroove: 120.6 / 2,
        lockedGroove: 106.4 / 2,
        bead: 297.7 / 2,
        labelThickness: Math.max(1.9, groove + 0.6),
        grooveThickness: groove,
      };
  }
}

const HOLLOW = 0.4;

/** A point of a cross-section: radius, height, and what the piece that ends here counts for in the light, if not its length. */
type ProfilePoint = [radius: number, height: number, weight?: number];

/** Half the cross-section, from the spindle hole outwards, as heights above the middle plane. */
export function recordProfile(d: RecordDimensions): ProfilePoint[] {
  const label = d.labelThickness / 2;
  const groove = d.grooveThickness / 2;
  const profile: ProfilePoint[] = [
    [d.hole, 0],
    [d.hole, label - 0.12],
    [d.hole + 0.12, label],
    // Hollow where the paper hides it. The paper lies so close to the vinyl that a browser which draws in software would mix the two.
    [d.hole + 0.6, label],
    [d.hole + 0.9, label - HOLLOW],
    [d.label - 0.9, label - HOLLOW],
    [d.label - 0.6, label],
    // What shows is the rim of one wide flat face, and is as flat as that.
    [d.raised - 0.5, label, d.raised - d.hole - 0.62],
  ];
  // The step from the raised centre down to the playing surface is a soft S.
  const step = Math.min(1.4, d.lockedGroove - d.raised - 0.4);
  for (let i = 1; i <= 6; i++) {
    const t = i / 6;
    profile.push([d.raised - 0.5 + (step + 0.5) * t, label + (groove - label) * t * t * (3 - 2 * t)]);
  }
  if (d.bead > 0) {
    // The rim rises to a rounded bead that keeps the playing surfaces of stacked records apart.
    const bead = d.labelThickness / 2;
    const start = d.firstGroove + 0.4;
    for (let i = 0; i <= 8; i++) {
      const t = i / 8;
      profile.push([start + (d.bead - start) * t, groove + (bead - groove) * t * t * (3 - 2 * t)]);
    }
  } else {
    // The first point keeps the turn into the rim off the playing surface.
    profile.push([d.radius - 1.6, groove], [d.radius - 1.2, groove]);
  }
  // Both faces slope to a narrow rounded edge.
  const last = profile[profile.length - 1] as [number, number];
  const nose = Math.min(0.3, last[1] * 0.5);
  profile.push([d.radius - nose, nose + 0.12], [d.radius - nose * 0.3, nose * 0.6], [d.radius, 0]);
  return profile;
}

/**
 * One face of a record, from its middle plane up, with uv in millimetres from the spindle. The other face is the same
 * mesh turned by half a turn. The label is a separate surface so that it can carry its own print.
 */
export function recordMeshes(options: RecordOptions, segments = 256): { vinyl: MeshData; label: MeshData } {
  const d = recordDimensions(options);
  const label = d.labelThickness / 2 + 0.03;
  return {
    vinyl: lathe(recordProfile(d), segments),
    label: lathe(
      [
        [d.hole + 0.25, label],
        // The ring that the die leaves around the spindle, a tenth of a millimetre proud.
        ...(d.hole < 10
          ? Array.from({ length: 9 }, (_, i): [number, number] => [
              15.6 + i * 0.2,
              label + 0.05 * (1 - Math.cos((i / 8) * 2 * Math.PI)),
            ])
          : []),
        [d.label - 0.05, label],
        [d.label, label - 0.05],
      ],
      segments,
    ),
  };
}

/**
 * Turns a cross-section about Z. Neighbouring pieces share a normal unless they meet at more than 40 degrees. The longer
 * piece counts for more, or a tiny rounded step would make the wide flat face beside it shine like a cone.
 */
export function lathe(profile: readonly Readonly<ProfilePoint>[], segments: number): MeshData {
  const rows: { r: number; z: number; nr: number; nz: number }[] = [];
  const pieces = profile.slice(1).map((end, i) => {
    const start = profile[i] as Readonly<ProfilePoint>;
    const dr = end[0] - start[0];
    const dz = end[1] - start[1];
    const length = Math.hypot(dr, dz) || 1;
    return { start, end, nr: -dz / length, nz: dr / length, length: end[2] ?? length };
  });
  const joined = (a: (typeof pieces)[number] | undefined, b: (typeof pieces)[number]) =>
    a !== undefined && a.nr * b.nr + a.nz * b.nz > Math.cos((40 * Math.PI) / 180);
  const blend = (a: (typeof pieces)[number], b: (typeof pieces)[number] | undefined) => {
    if (!b) return a;
    const nr = a.nr * a.length + b.nr * b.length;
    const nz = a.nz * a.length + b.nz * b.length;
    const length = Math.hypot(nr, nz);
    return { nr: nr / length, nz: nz / length };
  };
  pieces.forEach((piece, i) => {
    const before = pieces[i - 1];
    const after = pieces[i + 1];
    const a = joined(before, piece) ? blend(piece, before) : piece;
    const b = after && joined(piece, after) ? blend(piece, after) : piece;
    rows.push({ r: piece.start[0], z: piece.start[1], nr: a.nr, nz: a.nz });
    rows.push({ r: piece.end[0], z: piece.end[1], nr: b.nr, nz: b.nz });
  });

  const columns = segments + 1;
  const count = rows.length * columns;
  const position = new Float32Array(count * 3);
  const normal = new Float32Array(count * 3);
  const tangent = new Float32Array(count * 4);
  const uv = new Float32Array(count * 2);
  rows.forEach((row, j) => {
    for (let i = 0; i < columns; i++) {
      const angle = (2 * Math.PI * (i % segments)) / segments;
      const c = Math.cos(angle);
      const s = Math.sin(angle);
      const v = j * columns + i;
      position.set([row.r * c, row.r * s, row.z], v * 3);
      const n = [row.nr * c, row.nr * s, row.nz] as const;
      normal.set(n, v * 3);
      // +X laid onto the surface; on walls that face +X or -X, +Z is used instead.
      let t = [1 - n[0] * n[0], -n[0] * n[1], -n[0] * n[2]] as const;
      let length = Math.hypot(...t);
      if (length < 1e-3) {
        t = [0, 0, 1];
        length = 1;
      }
      tangent.set([t[0] / length, t[1] / length, t[2] / length, 1], v * 4);
      uv.set([row.r * c, row.r * s], v * 2);
    }
  });
  const index: number[] = [];
  for (let j = 0; j < rows.length; j += 2) {
    for (let i = 0; i < segments; i++) {
      const a = j * columns + i;
      const b = a + columns;
      index.push(a, b, b + 1, a, b + 1, a + 1);
    }
  }
  return { position, normal, tangent, uv, index: new Uint32Array(index) };
}

export interface GrooveMap {
  readonly innerRadius: number;
  readonly outerRadius: number;
  /**
   * Four values per step from the inner to the outer radius: turns since the first groove, share of the surface taken
   * by the groove, loudness, and groove spacing in millimetres.
   */
  readonly data: Float32Array;
  readonly steps: number;
  /** Outer and inner radius of each track. */
  readonly tracks: readonly (readonly [number, number])[];
}

/** Lays out one side: lead-in, tracks separated by gaps, run-out and locked groove. */
export function grooveMap(options: RecordOptions, seed: number | string, trackCount?: number): GrooveMap {
  const d = recordDimensions(options);
  const random = createRandom(seed).fork('grooves');
  const count = Math.max(
    1,
    Math.min(trackCount ?? (options.size === 12 ? 4 + random.int(3) : 1 + random.int(2)), 20),
  );
  const steps = 2048;
  const outerRadius = d.radius;
  const innerRadius = d.raised;
  // Music rarely fills a side to the legal minimum.
  const playedTo = d.lastGroove + random.range(0.02, 0.13) * (d.firstGroove - d.lastGroove);
  const gap = 0.8;
  const weights = Array.from({ length: count }, () => random.range(0.6, 1.5));
  const total = weights.reduce((sum, weight) => sum + weight, 0);
  const playable = d.firstGroove - playedTo - gap * (count - 1);
  const tracks: (readonly [number, number])[] = [];
  let edge = d.firstGroove;
  for (const weight of weights) {
    const inner = edge - (playable * weight) / total;
    tracks.push([edge, inner]);
    edge = inner - gap;
  }
  const loudness = tracks.map((_, i) => trackLoudness(random.fork(`track${i}`)));
  const spare = tracks.map(([outer, inner], i) => {
    const stream = random.fork(`spare${i}`);
    // One value about every third of a millimetre, over slower drifts.
    const fine = Array.from({ length: Math.ceil((outer - inner) * 3) + 2 }, () => stream.next());
    const slow = Array.from({ length: Math.ceil((outer - inner) / 3) + 2 }, () => stream.next());
    const at = (values: number[], t: number) => {
      const p = t * (values.length - 2);
      const j = Math.floor(p);
      return (values[j] as number) * (1 - p + j) + (values[j + 1] as number) * (p - j);
    };
    return (t: number) => 0.6 * at(fine, t) + 0.4 * at(slow, t);
  });

  const data = new Float32Array(steps * 4);
  const width = (outerRadius - innerRadius) / (steps - 1);
  let turns = 0;
  for (let i = steps - 1; i >= 0; i--) {
    const r = innerRadius + i * width;
    let pitch = 1.6;
    let loud = 0;
    const track = tracks.findIndex(([outer, inner]) => r <= outer && r >= inner);
    if (track >= 0) {
      const [outer, inner] = tracks[track] as readonly [number, number];
      loud = (loudness[track] as (t: number) => number)((outer - r) / (outer - inner));
      // Loud passages need wider spacing. The lathe widens it before they arrive and never exactly, so the strips of land
      // differ from turn to turn: the fine rings of a real side.
      const t = (outer - r) / (outer - inner);
      pitch = (0.085 + 0.055 * loud) * (0.885 + 0.42 * (spare[track] as (t: number) => number)(t) ** 2);
    } else if (r < playedTo) {
      pitch = r > d.lockedGroove ? 6 : 1000;
    } else if (r > d.firstGroove) {
      pitch = r < d.firstGroove + 4 ? 1.6 : 1000;
    }
    // The lead-in and lead-out are cut once per turn and a little deeper; on a real side they can be made out.
    const groove = track >= 0 ? 0.06 + 0.03 * loud : 0.1;
    turns += width / pitch;
    data.set([turns, pitch > 100 ? 0 : Math.min(groove / pitch, 0.96), loud, pitch], i * 4);
  }
  return { innerRadius, outerRadius, data, steps, tracks };
}

/** A song's loudness from start to end: sections of different level, a pulse, and fades at both ends. */
function trackLoudness(random: ReturnType<typeof createRandom>): (t: number) => number {
  const sections = Array.from({ length: 5 + random.int(5) }, () => random.range(0.25, 1));
  const fine = Array.from({ length: 160 }, () => random.range(-0.16, 0.16));
  return (t) => {
    const p = t * sections.length;
    const i = Math.min(Math.floor(p), sections.length - 1);
    const f = Math.min((p - i) * 7, 1);
    const level = (sections[Math.max(i - 1, 0)] as number) * (1 - f) + (sections[i] as number) * f;
    const detail = fine[Math.min(Math.floor(t * fine.length), fine.length - 1)] as number;
    return Math.min(Math.max(level + detail, 0.05), 1) * Math.min(1, t * 40, (1 - t) * 25);
  };
}
