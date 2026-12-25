import type { MeshData } from './mesh.js';
import { createRandom } from './random.js';
import { halfSlab, turnToBack } from './slab.js';

/** Collects triangles with their frames, for shapes that are made of a few flat pieces. */
class Builder {
  readonly #p: number[] = [];
  readonly #n: number[] = [];
  readonly #t: number[] = [];
  readonly #uv: number[] = [];
  readonly #i: number[] = [];

  vertex(p: Vec, n: Vec, t: Vec, u: number, v: number): number {
    this.#p.push(...p);
    this.#n.push(...n);
    this.#t.push(...t, 1);
    this.#uv.push(u, v);
    return this.#uv.length / 2 - 1;
  }

  triangle(a: number, b: number, c: number): void {
    this.#i.push(a, b, c);
  }

  /** A flat grid spanned by two edges. It faces the side from which u to v turns counter-clockwise. */
  sheet(
    origin: Vec,
    u: Vec,
    v: Vec,
    cellsU: number,
    cellsV: number,
    uvAt: (a: number, b: number) => [number, number],
  ): void {
    const [lu, lv] = [Math.hypot(...u), Math.hypot(...v)];
    const t: Vec = [u[0] / lu, u[1] / lu, u[2] / lu];
    const w: Vec = [v[0] / lv, v[1] / lv, v[2] / lv];
    const n: Vec = [t[1] * w[2] - t[2] * w[1], t[2] * w[0] - t[0] * w[2], t[0] * w[1] - t[1] * w[0]];
    const start = this.#uv.length / 2;
    for (let j = 0; j <= cellsV; j++) {
      for (let i = 0; i <= cellsU; i++) {
        const [a, b] = [i / cellsU, j / cellsV];
        const at = (k: 0 | 1 | 2) => origin[k] + u[k] * a + v[k] * b;
        this.vertex([at(0), at(1), at(2)], n, t, ...uvAt(a * lu, b * lv));
      }
    }
    for (let j = 0; j < cellsV; j++) {
      for (let i = 0; i < cellsU; i++) {
        const a = start + j * (cellsU + 1) + i;
        const b = a + cellsU + 1;
        this.#i.push(a, a + 1, b + 1, a, b + 1, b);
      }
    }
  }

  build(): MeshData {
    return {
      position: new Float32Array(this.#p),
      normal: new Float32Array(this.#n),
      tangent: new Float32Array(this.#t),
      uv: new Float32Array(this.#uv),
      index: new Uint32Array(this.#i),
    };
  }
}
type Vec = readonly [number, number, number];

export interface PocketOptions {
  readonly width: number;
  readonly height: number;
  readonly depth: number;
  /** Thickness of the board. */
  readonly board: number;
  /** How far the two boards stand apart at the middle of the mouth, beyond their normal distance. */
  readonly gape?: number;
  readonly seed?: number;
}

/** How far a face stands out from its flat place at a point, in millimetres. `side` is 1 for the front, -1 for the back. */
export type Bow = (x: number, y: number, side: 1 | -1) => number;

export interface PocketMeshes {
  /** Set when the boards bow apart at the mouth. */
  readonly bow?: Bow;
  /** Printed outside, front half. uv in millimetres from the middle of the front, running on around the edges. */
  readonly front: MeshData;
  /** Printed outside, back half, seen from behind. */
  readonly back: MeshData;
  /** Raw cut edge of the board around the mouth. */
  readonly lip: MeshData;
  /** Inside of the pocket. */
  readonly inside: MeshData;
}

/** A folded board pocket: closed at the left, top and bottom, open at the right. */
export function pocket(options: PocketOptions): PocketMeshes {
  const { width: w, height: h, depth: d, board: t } = options;
  const shape = {
    width: w,
    height: h,
    depth: d,
    edgeRadius: Math.min(t * 0.95, d / 2),
    cornerRadius: Math.max(t * 1.6, 0.9),
    maxCell: 14,
  };
  const front = halfSlab({ ...shape, open: 'right' });
  const back = turnToBack(halfSlab({ ...shape, open: 'left' }));

  const inner = { y: h / 2 - t, z: d / 2 - t };
  const lip = new Builder();
  for (const mesh of [front, back]) {
    // The outline of the mouth: vertices on the plane x = w/2, in order of y.
    const outline: Vec[] = [];
    for (let i = 0; i < mesh.position.length; i += 3) {
      if (Math.abs((mesh.position[i] as number) - w / 2) < 1e-4)
        outline.push([w / 2, mesh.position[i + 1] as number, mesh.position[i + 2] as number]);
    }
    const side = mesh === front ? 1 : -1;
    outline.sort((a, b) => a[1] - b[1] || side * (a[1] < 0 ? a[2] - b[2] : b[2] - a[2]));
    const rows = outline.map((p) => {
      const q: Vec = [p[0], clamp(p[1], inner.y), side * Math.min(Math.abs(p[2]), inner.z)];
      const a = lip.vertex(p, [1, 0, 0], [0, 1, 0], p[1], p[2]);
      return [a, lip.vertex(q, [1, 0, 0], [0, 1, 0], q[1], q[2])] as const;
    });
    rows.slice(1).forEach(([a, b], i) => {
      const [c, e] = rows[i] as readonly [number, number];
      if (side > 0) {
        lip.triangle(c, e, a);
        lip.triangle(e, b, a);
      } else {
        lip.triangle(c, a, e);
        lip.triangle(e, a, b);
      }
    });
  }

  const inside = new Builder();
  const left = -w / 2 + t;
  const run = w / 2 - left;
  const uv = (a: number, b: number): [number, number] => [left + a, -inner.y + b];
  const [nu, nv] = [Math.ceil(run / 14), Math.ceil((2 * inner.y) / 14)];
  // Back board seen from the front, front board seen from behind, then the three folded edges.
  inside.sheet([left, -inner.y, -inner.z], [run, 0, 0], [0, 2 * inner.y, 0], nu, nv, uv);
  inside.sheet([left, inner.y, inner.z], [run, 0, 0], [0, -2 * inner.y, 0], nu, nv, uv);
  inside.sheet([left, -inner.y, inner.z], [run, 0, 0], [0, 0, -2 * inner.z], nu, 1, uv);
  inside.sheet([left, inner.y, -inner.z], [run, 0, 0], [0, 0, 2 * inner.z], nu, 1, uv);
  inside.sheet([left, -inner.y, inner.z], [0, 0, -2 * inner.z], [0, 2 * inner.y, 0], 1, nv, uv);

  const meshes = { front, back, lip: lip.build(), inside: inside.build() };
  if (options.gape) {
    const bend = mouthBend(options);
    for (const mesh of Object.values(meshes)) deform(mesh, bend);
    return { ...meshes, bow: (x, y, side) => side * bend(x, y, (side * d) / 2) };
  }
  return meshes;
}

/** Cut boards never close perfectly flat: they bow apart in the middle of the mouth, a little unevenly. */
function mouthBend({ width, height, depth, board, gape = 0, seed = 1 }: PocketOptions) {
  const random = createRandom(seed).fork('mouth');
  const [skewFront, skewBack] = [random.range(-0.5, 0.5), random.range(-0.5, 0.5)];
  const [shareFront, shareBack] = [random.range(0.35, 0.65), random.range(0.35, 0.65)];
  const start = width / 2 - Math.min(110, width * 0.4);
  const level = Math.max(depth / 2 - board, 1e-3);
  return (x: number, y: number, z: number) => {
    if (x <= start) return 0;
    const run = (x - start) / (width / 2 - start);
    const [skew, share] = z > 0 ? [skewFront, shareFront] : [skewBack, shareBack];
    const v = clamp((y / height) * 2, 1);
    const bow = (1 - v * v) ** 2 * (1 + skew * v);
    return clamp(z / level, 1) * gape * share * run * run * bow;
  };
}

/** Moves a mesh along Z and tilts its normals to match. */
function deform(mesh: MeshData, bend: (x: number, y: number, z: number) => number): void {
  const { position: p, normal: n } = mesh;
  for (let i = 0; i < p.length; i += 3) {
    const [x, y, z] = [p[i] as number, p[i + 1] as number, p[i + 2] as number];
    const e = 0.05;
    const dx = (bend(x + e, y, z) - bend(x - e, y, z)) / (2 * e);
    const dy = (bend(x, y + e, z) - bend(x, y - e, z)) / (2 * e);
    const nz = n[i + 2] as number;
    const tilted: Vec = [(n[i] as number) - dx * nz, (n[i + 1] as number) - dy * nz, nz];
    const l = Math.hypot(...tilted);
    n.set([tilted[0] / l, tilted[1] / l, tilted[2] / l], i);
    p[i + 2] = z + bend(x, y, z);
  }
}

export interface TrayMeshes {
  /** Printed outside: the face and the four sides. */
  readonly outside: MeshData;
  readonly lip: MeshData;
  readonly inside: MeshData;
}

/** Half of a box: a face with four sides, open towards -Z. Its rim lies in the plane z = 0. */
export function tray(width: number, height: number, depth: number, board: number): TrayMeshes {
  const outside = halfSlab({
    width,
    height,
    depth: depth * 2,
    edgeRadius: Math.min(0.5, board * 0.4),
    cornerRadius: 0.8,
  });
  const [x, y, z] = [width / 2 - board, height / 2 - board, depth - board];
  const lip = new Builder();
  const inside = new Builder();
  const plain = (a: number, b: number): [number, number] => [a, b];
  lip.sheet([-width / 2, -height / 2, 0], [0, height, 0], [board, 0, 0], 1, 1, plain);
  lip.sheet([x, -height / 2, 0], [0, height, 0], [board, 0, 0], 1, 1, plain);
  lip.sheet([-x, -height / 2, 0], [0, board, 0], [2 * x, 0, 0], 1, 1, plain);
  lip.sheet([-x, y, 0], [0, board, 0], [2 * x, 0, 0], 1, 1, plain);
  inside.sheet([-x, y, z], [2 * x, 0, 0], [0, -2 * y, 0], 1, 1, plain);
  inside.sheet([-x, -y, z], [2 * x, 0, 0], [0, 0, -z], 1, 1, plain);
  inside.sheet([-x, y, 0], [2 * x, 0, 0], [0, 0, z], 1, 1, plain);
  inside.sheet([-x, -y, z], [0, 0, -z], [0, 2 * y, 0], 1, 1, plain);
  inside.sheet([x, -y, 0], [0, 0, z], [0, 2 * y, 0], 1, 1, plain);
  return { outside, lip: lip.build(), inside: inside.build() };
}

/**
 * The collar of a box: a frame of four walls that stands in one half and guides the other onto it. It rises from the
 * plane z = 0 towards -Z, the open side of a tray.
 */
export function collar(width: number, height: number, rise: number, board: number): MeshData {
  const into = new Builder();
  const plain = (a: number, b: number): [number, number] => [a, b];
  const [x, y] = [width / 2, height / 2];
  const [u, v] = [x - board, y - board];
  // Outside, then inside, then the rim.
  into.sheet([-x, -y, -rise], [2 * x, 0, 0], [0, 0, rise], 1, 1, plain);
  into.sheet([-x, y, 0], [2 * x, 0, 0], [0, 0, -rise], 1, 1, plain);
  into.sheet([-x, -y, -rise], [0, 0, rise], [0, 2 * y, 0], 1, 1, plain);
  into.sheet([x, -y, 0], [0, 0, -rise], [0, 2 * y, 0], 1, 1, plain);
  into.sheet([-u, -v, 0], [2 * u, 0, 0], [0, 0, -rise], 1, 1, plain);
  into.sheet([-u, v, -rise], [2 * u, 0, 0], [0, 0, rise], 1, 1, plain);
  into.sheet([-u, -v, 0], [0, 0, -rise], [0, 2 * v, 0], 1, 1, plain);
  into.sheet([u, -v, -rise], [0, 0, rise], [0, 2 * v, 0], 1, 1, plain);
  into.sheet([-x, -y, -rise], [0, 2 * y, 0], [board, 0, 0], 1, 1, plain);
  into.sheet([u, -y, -rise], [0, 2 * y, 0], [board, 0, 0], 1, 1, plain);
  into.sheet([-u, -y, -rise], [0, board, 0], [2 * u, 0, 0], 1, 1, plain);
  into.sheet([-u, v, -rise], [0, board, 0], [2 * u, 0, 0], 1, 1, plain);
  return into.build();
}

export interface InnerSleeveOptions {
  readonly width: number;
  readonly height: number;
  readonly depth: number;
  /** Radius of the hole over the label. 0 for a closed sleeve. */
  readonly hole: number;
}

export interface InnerSleeveMeshes {
  readonly front: MeshData;
  readonly back: MeshData;
  /** Unprinted paper: both plies seen from inside, and the folded edges. */
  readonly inside: MeshData;
}

/**
 * A paper sleeve: two plies joined at the left, top and bottom, with a round hole through both. The plies lie flat over
 * the record and close towards the folds, where the sleeve is hardly thicker than its paper.
 */
export function innerSleeve({ width, height, depth, hole }: InnerSleeveOptions): InnerSleeveMeshes {
  const [x, y] = [width / 2, height / 2];
  const paper = 0.1;
  /** How far from a fold the plies begin to close. The rim of the record needs the rest of the width. */
  const closing = Math.min(1.1, depth);
  // The part that lies flat: up to the mouth on the right, short of the folds elsewhere.
  const [left, top] = [closing - x, y - closing];
  const ply = (z: number, fold: number, facing: 1 | -1, into: Builder) => {
    const at = (px: number, py: number, pz: number, n: Vec = [0, 0, facing]) => {
      // Along the sheet, as far as it runs with the print.
      const along = Math.hypot(1 - n[0] * n[0], n[0] * n[1], n[0] * n[2]) * facing;
      const t: Vec = [(1 - n[0] * n[0]) / along, (-n[0] * n[1]) / along, (-n[0] * n[2]) / along];
      return into.vertex([px, py, pz], n, t, px * facing, py);
    };
    // Seen from the side it faces, a triangle turns counter-clockwise.
    const triangle = (a: number, b: number, c: number) =>
      facing > 0 ? into.triangle(a, b, c) : into.triangle(a, c, b);
    const quad = (a: number, b: number, c: number, d: number) => {
      triangle(a, b, c);
      triangle(a, c, d);
    };
    if (!hole) quad(at(left, -top, z), at(x, -top, z), at(x, top, z), at(left, top, z));
    else {
      // Rays from the hole to the outline, with one ray through each corner.
      const angles: number[] = [];
      const [right, over] = [Math.atan2(top, x), Math.atan2(top, left)];
      const stops = [-right, right, over, 2 * Math.PI - over, 2 * Math.PI - right];
      stops.slice(1).forEach((to, i) => {
        const from = stops[i] as number;
        for (let k = 0; k < 24; k++) angles.push(from + ((to - from) * k) / 24);
      });
      const rows = [...angles, stops[4] as number].map((angle) => {
        const [c, s] = [Math.cos(angle), Math.sin(angle)];
        const reach = Math.min(
          (c > 0 ? x : -left) / Math.max(Math.abs(c), 1e-6),
          top / Math.max(Math.abs(s), 1e-6),
        );
        return [at(hole * c, hole * s, z), at(reach * c, reach * s, z)] as const;
      });
      rows.slice(1).forEach(([a, b], i) => {
        const [c, e] = rows[i] as readonly [number, number];
        quad(c, e, b, a);
      });
    }
    const drop = Math.abs(z - fold);
    const length = Math.hypot(drop, closing);
    // The same slope is seen from outside or from inside.
    const [out, up] = [(Math.sign(z) * facing * drop) / length, (facing * closing) / length];
    const strip = (n: Vec, ...corners: [number, number, number][]) => {
      const [a, b, c, d] = corners.map(([px, py, pz]) => at(px, py, pz, n)) as [
        number,
        number,
        number,
        number,
      ];
      quad(a, b, c, d);
    };
    strip([-out, 0, up], [-x, y, fold], [-x, -y, fold], [left, -top, z], [left, top, z]);
    strip([0, out, up], [x, y, fold], [-x, y, fold], [left, top, z], [x, top, z]);
    strip([0, -out, up], [-x, -y, fold], [x, -y, fold], [x, -top, z], [left, -top, z]);
  };
  const [front, back, inside] = [new Builder(), new Builder(), new Builder()];
  const z = depth / 2;
  const fold = 1.2 * paper;
  ply(z, fold, 1, front);
  ply(-z, -fold, -1, back);
  ply(z - paper, fold - paper, -1, inside);
  ply(-z + paper, paper - fold, 1, inside);
  const plain = (a: number, b: number): [number, number] => [a, b];
  inside.sheet([-x, -y, -fold], [0, 0, 2 * fold], [0, height, 0], 1, 1, plain);
  inside.sheet([-x, -y, -fold], [width, 0, 0], [0, 0, 2 * fold], 1, 1, plain);
  inside.sheet([-x, y, fold], [width, 0, 0], [0, 0, -2 * fold], 1, 1, plain);
  return { front: front.build(), back: back.build(), inside: inside.build() };
}

const clamp = (value: number, limit: number) => Math.min(Math.max(value, -limit), limit);
