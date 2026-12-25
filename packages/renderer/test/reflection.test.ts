/**
 * Compares the shader's formula for blurred reflections of the lamps with a simulation of single slopes. `reflected`
 * repeats `boxSpecular` of src/glsl/studio.ts, without shadows. Change both together.
 */
import { Vector3 } from 'three';
import { expect, it } from 'vitest';
import { LIGHTINGS } from '../src/lightings.js';
import { applyStudio, createStudioUniforms } from '../src/studio.js';

const u = createStudioUniforms();
applyStudio(u, LIGHTINGS.studio);
const camera = new Vector3(0, 0, 1330);
const luminance = (c: Vector3) => 0.2126 * c.x + 0.7152 * c.y + 0.0722 * c.z;
/** Fresnel reflectance of a coat of index 1.5. */
const fresnel = (cosine: number) => {
  const c = Math.min(Math.max(cosine, 0), 1);
  const g = Math.sqrt(1.25 + c * c);
  const [a, b] = [(g - c) / (g + c), (c * (g + c) - 1) / (c * (g - c) + 1)];
  return 0.5 * a * a * (1 + b * b);
};
const erf = (x: number) => {
  const k = 0.140012 * x * x;
  return Math.sign(x) * Math.sqrt(Math.max(1 - Math.exp((-x * x * (1.2732395 + k)) / (1 + k)), 0));
};
let state = 1;
const random = () => {
  state = (state * 1664525 + 1013904223) >>> 0;
  return state / 4294967296;
};
const gauss = () => Math.sqrt(-2 * Math.log(random() + 1e-12)) * Math.cos(2 * Math.PI * random());

const lamps = Array.from({ length: u.uBoxCount.value }, (_, i) => {
  const [centre, across, up] = [u.uBoxCenter, u.uBoxAcross, u.uBoxUp].map(
    ({ value }) => value[i] as Vector3,
  ) as [Vector3, Vector3, Vector3];
  const { x, y } = u.uBoxHalf.value[i] as { x: number; y: number };
  return {
    centre,
    axes: [across, up] as const,
    facing: new Vector3().crossVectors(across, up),
    half: [x, y] as const,
    level: luminance(u.uBoxRadiance.value[i] as Vector3),
    falloff: u.uBoxFalloff.value[i] as number,
    feather: u.uBoxFeather.value[i] as number,
  };
});
type Lamp = (typeof lamps)[number];

/** Light of a lamp, blurred by a variance on its plane, around a point of that plane. */
function level(lamp: Lamp, q: readonly number[], variance: readonly number[]): number {
  let [seen, rim] = [1, 0];
  for (const k of [0, 1] as const) {
    const [h, at, v] = [lamp.half[k], q[k] as number, variance[k] as number];
    const spread = Math.sqrt(2 * v + (lamp.feather * h) ** 2) + 0.5;
    seen *= 0.5 * (erf((h - at) / spread) + erf((h + at) / spread));
    const blur = (2 * v) / (h * h);
    const edge = Math.min(Math.abs(at) / h, 1) ** 2;
    rim += 0.5 * (edge + ((1 / 3 - edge) * blur) / (blur + 0.5));
  }
  return lamp.level * seen * (1 - lamp.falloff * rim);
}

/** What a perfect mirror shows in one direction. */
function mirror(p: Vector3, r: Vector3): number {
  let sum = 0;
  for (const lamp of lamps) {
    const down = r.dot(lamp.facing);
    const reach = lamp.centre.clone().sub(p).dot(lamp.facing) / down;
    if (down > -1e-3 || reach <= 0) continue;
    const hit = p.clone().addScaledVector(r, reach).sub(lamp.centre);
    sum += level(
      lamp,
      lamp.axes.map((axis) => hit.dot(axis)),
      [0, 0],
    );
  }
  return sum;
}

function reflected(p: Vector3, v: Vector3, n: Vector3, frame: [Vector3, Vector3], cov: [number, number]) {
  let sum = 0;
  const mirrored = v.clone().negate().reflect(n);
  for (const lamp of lamps) {
    const centre = lamp.centre.clone().sub(p);
    const plane = centre.dot(lamp.facing);
    if (plane > -1e-3) continue;
    const toPlane = mirrored.dot(lamp.facing);
    const hit =
      toPlane < -1e-3
        ? mirrored
            .clone()
            .multiplyScalar(plane / toPlane)
            .sub(centre)
        : mirrored.clone().multiplyScalar(1e6);
    const near = lamp.axes.map((axis, k) => {
      const h = lamp.half[k] as number;
      return Math.min(Math.max(hit.dot(axis), -h), h);
    }) as [number, number];
    const r = centre
      .addScaledVector(lamp.axes[0], near[0])
      .addScaledVector(lamp.axes[1], near[1])
      .normalize();
    const m = v.clone().add(r).normalize();
    const mn = m.dot(n);
    if (mn < 0.2 || r.dot(n) <= 0) continue;
    const down = r.dot(lamp.facing);
    const moves = frame.map((d) => {
      const e = m.clone().multiplyScalar(m.dot(d)).sub(d).multiplyScalar(mn);
      const turned = m.clone().multiplyScalar(e.dot(v)).addScaledVector(e, m.dot(v)).multiplyScalar(2);
      turned.addScaledVector(r, -turned.dot(lamp.facing) / down).multiplyScalar(plane / down);
      return { slope: n.dot(d) - m.dot(d) / mn, on: lamp.axes.map((axis) => turned.dot(axis)) };
    });
    const at = near.map((x, k) => x - moves.reduce((s, { slope, on }) => s + slope * (on[k] as number), 0));
    const variance = near.map((_, k) =>
      moves.reduce((s, { on }, j) => s + (on[k] as number) ** 2 * (cov[j] as number), 0),
    );
    const middle = at.map((q, k) => {
      const [h, wander] = [lamp.half[k] as number, 1.6 * Math.sqrt(variance[k] as number)];
      const inside = (x: number) => Math.min(Math.max(x, -h), h);
      return 0.5 * (inside(q - wander) + inside(q + wander));
    }) as [number, number];
    const there = lamp.centre.clone().sub(p);
    there.addScaledVector(lamp.axes[0], middle[0]).addScaledVector(lamp.axes[1], middle[1]).normalize();
    sum += level(lamp, at, variance) * fresnel(Math.sqrt(0.5 + 0.5 * there.dot(v)));
  }
  return sum;
}

/** Root mean square error over a cover, in percent of the brightest reflection on it, or of a barely visible one. */
function error(yaw: number, pitch: number, cov: [number, number], samples: number, lean = 0): number {
  const turn = (x: number, y: number, z: number) =>
    new Vector3(x, y, z)
      .applyAxisAngle(new Vector3(0, 1, 0), (yaw * Math.PI) / 180)
      .applyAxisAngle(new Vector3(1, 0, 0), (pitch * Math.PI) / 180);
  // With a lean, the normal is tilted as by a fold while the axes stay those of the flat surface, as in the materials.
  const [n, t, b] = [turn(-lean, 0, 1).normalize(), turn(1, 0, 0), turn(0, 1, 0)];
  let [peak, square, count] = [0, 0, 0];
  for (const y of [-140, -70, 0, 70, 140])
    for (const x of [-140, -70, 0, 70, 140]) {
      const p = t.clone().multiplyScalar(x).addScaledVector(b, y);
      const v = camera.clone().sub(p).normalize();
      let exact = 0;
      for (let i = 0; i < samples; i++) {
        const m = n
          .clone()
          .addScaledVector(t, Math.sqrt(cov[0]) * gauss())
          .addScaledVector(b, Math.sqrt(cov[1]) * gauss())
          .normalize();
        const r = v.clone().negate().reflect(m);
        if (m.dot(v) > 0 && r.dot(n) > 0) exact += (mirror(p, r) * fresnel(m.dot(v))) / samples;
      }
      peak = Math.max(peak, exact);
      square += (reflected(p, v, n, [t, b], cov) - exact) ** 2;
      count++;
    }
  return (100 * Math.sqrt(square / count)) / Math.max(peak, 0.005);
}

const finishes: [string, [number, number], number][] = [
  ['polished vinyl', [0.012 ** 2, 0.012 ** 2], 2],
  ['a gloss coat', [0.055 ** 2, 0.055 ** 2], 4],
  ['a satin coat', [0.22 ** 2, 0.22 ** 2], 10],
  ['a matte coat', [0.4 ** 2, 0.4 ** 2], 18],
  ['grooves', [0.0004, 0.01], 6.5],
];
it.each(finishes)('reflections of the lamps in %s come close to a simulation', (_, cov, limit) => {
  for (const [yaw, pitch, lean] of [
    [35, 0, 0],
    [-20, 10, 0],
    [60, -10, 0],
    [0, -35, 0],
    [0, 0, 0.35],
    [80, 0, 0],
  ] as const) {
    const off = error(yaw, pitch, cov, 4000, lean);
    expect(off, `yaw ${yaw}, pitch ${pitch}, lean ${lean}`).toBeLessThan(limit);
  }
});
