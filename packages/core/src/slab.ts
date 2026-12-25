import type { MeshData } from './mesh.js';

export interface HalfSlabOptions {
  /** Outer size, X. */
  readonly width: number;
  /** Outer size, Y. */
  readonly height: number;
  /** Outer size of the whole slab, Z. This mesh is the half in front of its middle plane. */
  readonly depth: number;
  /** Radius of the rounding between the face and the sides. */
  readonly edgeRadius: number;
  /** Radius of the corners seen from the front. At least `edgeRadius`. */
  readonly cornerRadius: number;
  /** Longest flat cell. Small cells are only needed when vertices will be displaced. */
  readonly maxCell?: number;
  /** Side on which the slab is left open: the face runs straight to its edge there, and no side wall is made. */
  readonly open?: 'left' | 'right';
}

/** How far a half slab's surface runs past the outer edge of its face, in unfolded millimetres. */
export function halfSlabWrap(options: Pick<HalfSlabOptions, 'depth' | 'edgeRadius'>): number {
  const { depth, edgeRadius: r } = options;
  return (Math.PI / 2 - 1) * r + Math.max(depth / 2 - r, 0);
}

/**
 * The front half of a rounded slab: the face, its rounded edges and the sides down to the middle plane.
 *
 * The surface is described by unfolding it. A point keeps its (x, y) on the face, and continues past the edge by the
 * distance walked over the rounding and down the side, so a crease or a print runs over the edge without a seam. At the
 * corners there is more unfolded sheet than surface; walking outwards at any angle there leads down the corner.
 */
export function halfSlab(options: HalfSlabOptions): MeshData {
  const { width, height, depth, edgeRadius: r, cornerRadius: rc } = options;
  if (rc < r) throw new RangeError('cornerRadius must be at least edgeRadius');
  if (depth / 2 < r) throw new RangeError('edgeRadius must not exceed half the depth');
  if (width < 2 * rc || height < 2 * rc) throw new RangeError('the slab is smaller than its corners');

  const flat = rc - r;
  const arc = (Math.PI / 2) * r;
  const side = depth / 2 - r;
  const steps = profileSteps(flat, arc, side);
  const xs = axisLines(width / 2 - rc, steps, options.maxCell);
  if (options.open === 'right') xs.splice(xs.length - steps.length, steps.length, width / 2);
  if (options.open === 'left') xs.splice(0, steps.length, -width / 2);
  const ys = axisLines(height / 2 - rc, steps, options.maxCell);
  const hx = width / 2 - rc;
  const hy = height / 2 - rc;

  const count = xs.length * ys.length;
  const position = new Float32Array(count * 3);
  const normal = new Float32Array(count * 3);
  const tangent = new Float32Array(count * 4);
  const uv = new Float32Array(count * 2);

  let v = 0;
  for (const y of ys) {
    for (const x of xs) {
      const flush = options.open === (x < 0 ? 'left' : 'right');
      const dx = flush ? 0 : Math.sign(x) * Math.max(Math.abs(x) - hx, 0);
      const dy = Math.sign(y) * Math.max(Math.abs(y) - hy, 0);
      const s = Math.max(Math.abs(dx), Math.abs(dy));
      const length = Math.hypot(dx, dy);
      // Direction walked, seen from the front. On the flat it is not defined and not needed.
      const cx = length > 0 ? dx / length : 0;
      const cy = length > 0 ? dy / length : 0;

      let out: number;
      let z: number;
      let slope: number; // angle of the normal from +Z towards the walking direction
      if (s <= flat) {
        out = s;
        z = depth / 2;
        slope = 0;
      } else if (s <= flat + arc) {
        slope = (s - flat) / r;
        out = flat + r * Math.sin(slope);
        z = depth / 2 - r + r * Math.cos(slope);
      } else {
        slope = Math.PI / 2;
        out = rc;
        z = depth / 2 - r - (s - flat - arc);
      }
      const nx = Math.sin(slope) * cx;
      const ny = Math.sin(slope) * cy;
      const nz = Math.cos(slope);

      position.set([(flush ? x : clampTo(x, hx)) + out * cx, clampTo(y, hy) + out * cy, z], v * 3);
      normal.set([nx, ny, nz], v * 3);
      // The surface direction of +u: rotate +X about the fold axis by the same angle as the normal.
      const k = 1 / (1 + nz);
      tangent.set([1 - nx * nx * k, -nx * ny * k, -nx, 1], v * 4);
      uv.set([x, y], v * 2);
      v++;
    }
  }

  const index = new Uint32Array((xs.length - 1) * (ys.length - 1) * 6);
  let i = 0;
  for (let row = 0; row < ys.length - 1; row++) {
    for (let col = 0; col < xs.length - 1; col++) {
      const a = row * xs.length + col;
      const b = a + 1;
      const c = a + xs.length;
      const d = c + 1;
      // Cut corner cells along the outward diagonal, so all four corners are shaped alike.
      const outward = row < ys.length / 2 - 0.5 === col < xs.length / 2 - 0.5;
      index.set(outward ? [a, b, d, a, d, c] : [a, b, c, b, d, c], i);
      i += 6;
    }
  }
  return { position, normal, tangent, uv, index };
}

/** Turns a mesh by half a turn about Y, so that a front half becomes the back half. The surface keeps its own uv. */
export function turnToBack(mesh: MeshData): MeshData {
  const flip = (source: Float32Array, stride: number) => {
    const out = source.slice();
    for (let i = 0; i < out.length; i += stride) {
      out[i] = -(out[i] as number);
      out[i + 2] = -(out[i + 2] as number);
    }
    return out;
  };
  return {
    position: flip(mesh.position, 3),
    normal: flip(mesh.normal, 3),
    tangent: flip(mesh.tangent, 4),
    uv: mesh.uv.slice(),
    index: mesh.index.slice(),
  };
}

/**
 * A slab whose edge at `side` (the sign of u, or 0 for both) is not an edge in truth: the sheet runs on over a crease into
 * the next slab. Seen by the light it only dips there, instead of turning away to the side.
 */
export function creased(mesh: MeshData, side: -1 | 0 | 1, halfWidth: number, reach: number): MeshData {
  const normal = mesh.normal.slice();
  const tangent = mesh.tangent.slice();
  // The first vertex lies in a corner, where the sides turn away; the sum over all of them faces as the slab does.
  let sum = 0;
  for (let v = 2; v < normal.length; v += 3) sum += normal[v] as number;
  const facing = Math.sign(sum);
  for (let v = 0; v < mesh.uv.length / 2; v++) {
    const u = mesh.uv[v * 2] as number;
    if ((side !== 0 && Math.sign(u) !== side) || Math.abs(u) < halfWidth - reach) continue;
    // The upper and lower ends keep their own rounding.
    const nx = 0.22 * (normal[v * 3] as number);
    const ny = normal[v * 3 + 1] as number;
    const nz = facing * Math.sqrt(Math.max(1 - nx * nx - ny * ny, 0));
    normal.set([nx, ny, nz], v * 3);
    const length = Math.hypot(nz, nx) || 1;
    tangent.set([nz / length, 0, -nx / length], v * 4);
  }
  return { ...mesh, normal, tangent };
}

const clampTo = (value: number, limit: number) => Math.min(Math.max(value, -limit), limit);

function profileSteps(flat: number, arc: number, side: number): number[] {
  const steps: number[] = [];
  if (flat > 0) steps.push(flat);
  const arcSteps = 6;
  for (let i = 1; i <= arcSteps; i++) steps.push(flat + (arc * i) / arcSteps);
  if (side > 0) steps.push(flat + arc + side);
  return steps;
}

function axisLines(half: number, steps: readonly number[], maxCell = Number.POSITIVE_INFINITY): number[] {
  const inner: number[] = [];
  const cells = Math.max(1, Math.ceil((2 * half) / maxCell));
  for (let i = 0; i <= cells; i++) inner.push(-half + (2 * half * i) / cells);
  const before = [...steps].reverse().map((step) => -half - step);
  return [...before, ...inner, ...steps.map((step) => half + step)];
}
