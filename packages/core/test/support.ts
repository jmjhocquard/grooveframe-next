import type { MeshData } from '../src/internal.js';

export type Vec3 = [number, number, number];
export const at = (data: ArrayLike<number>, vertex: number, stride = 3): Vec3 => [
  data[vertex * stride] as number,
  data[vertex * stride + 1] as number,
  data[vertex * stride + 2] as number,
];
export const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a: Vec3, b: Vec3): Vec3 => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
export const length = (a: Vec3) => Math.hypot(...a);

export function* triangles(mesh: MeshData): Generator<{ vertices: Vec3; cross: Vec3; area: number }> {
  for (let i = 0; i < mesh.index.length; i += 3) {
    const vertices: Vec3 = [
      mesh.index[i] as number,
      mesh.index[i + 1] as number,
      mesh.index[i + 2] as number,
    ];
    const [a, b, c] = vertices.map((vertex) => at(mesh.position, vertex)) as [Vec3, Vec3, Vec3];
    const n = cross(sub(b, a), sub(c, a));
    yield { vertices, cross: n, area: length(n) / 2 };
  }
}

/** Every normal and tangent is a unit vector, they are perpendicular, and no value is NaN. */
export function frameErrors(mesh: MeshData): number {
  let worst = 0;
  for (let v = 0; v < mesh.position.length / 3; v++) {
    const n = at(mesh.normal, v);
    const t = at(mesh.tangent, v, 4);
    const errors = [Math.abs(length(n) - 1), Math.abs(length(t) - 1), Math.abs(dot(n, t))];
    for (const error of errors)
      worst = Number.isFinite(error) ? Math.max(worst, error) : Number.POSITIVE_INFINITY;
  }
  return worst;
}
