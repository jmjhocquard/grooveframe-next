/**
 * Where light goes that meets a clear record: rays through a slab of index 1.54 with grooves in both faces.
 *
 *   node prototypes/clear/trace.ts
 *
 * Prints, for several shares of groove and directions of view, how much passes straight on, how much leaves the back in
 * another direction and how far that lies from straight on, and how much returns to the front.
 */
const IOR = 1.54;
const PITCH = 0.113;
const THICK = 1.1;
type V = [number, number, number];
let state = 1;
const random = () => {
  state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
  return state / 4294967296;
};
const dot = (a: V, b: V) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/** Depth of the groove at x and its slope: a V of 45 degrees with a tenth of its half-width rounded at each end. */
function face(x: number, share: number): [number, number] {
  const half = (share * PITCH) / 2;
  const at = ((((x / PITCH) % 1) + 1.5) % 1) - 0.5;
  const d = Math.abs(at * PITCH);
  if (d >= half) return [0, 0];
  const e = 0.12 * half;
  const slope = d < e ? d / e : d > half - e ? (half - d) / e : 1;
  const depth =
    d > half - e ? (half - d) ** 2 / (2 * e) : d < e ? half - e - d ** 2 / (2 * e) + 0 : half - d - e / 2;
  return [depth, Math.sign(at) * slope];
}
function fresnel(c: number, from: number, to: number): number {
  const s2 = (from / to) ** 2 * (1 - c * c);
  if (s2 >= 1) return 1;
  const t = Math.sqrt(1 - s2);
  const a = (from * c - to * t) / (from * c + to * t);
  const b = (from * t - to * c) / (from * t + to * c);
  return (a * a + b * b) / 2;
}

/** x runs across the grooves, y along them, z towards the viewer. Returns the direction in which the ray leaves. */
function trace(d: V, share: number, shift: [number, number]): V {
  let p: V = [random() * PITCH, 0, THICK / 2 + 0.001];
  let v = d;
  let inside = false;
  for (let bounce = 0; bounce < 40; bounce++) {
    // Walk in small steps until the ray crosses a face, then halve the step.
    const height = (q: V) => {
      const top = THICK / 2 - face(q[0] + shift[0], share)[0];
      const bottom = -THICK / 2 + face(q[0] + shift[1], share)[0];
      return Math.min(top - q[2], q[2] - bottom); // positive inside
    };
    let t = 1e-6;
    const limit = 60;
    let low = t;
    let hit = false;
    while (t < limit) {
      const q: V = [p[0] + v[0] * t, p[1] + v[1] * t, p[2] + v[2] * t];
      const h = height(q);
      if (h > 0 !== inside && Math.abs(h) > 1e-9) {
        hit = true;
        break;
      }
      if (!inside && Math.abs(q[2]) > THICK / 2 + 0.002) break;
      low = t;
      t += Math.max(Math.abs(h) * 0.6, 2e-4);
    }
    if (!hit) return inside ? [0, 0, 0] : v;
    let high = t;
    for (let i = 0; i < 30; i++) {
      const m = (low + high) / 2;
      if (height([p[0] + v[0] * m, 0, p[2] + v[2] * m]) > 0 !== inside) high = m;
      else low = m;
    }
    const q: V = [p[0] + v[0] * high, 0, p[2] + v[2] * high];
    const front = q[2] > 0;
    const slope = face(q[0] + (shift[front ? 0 : 1] as number), share)[1];
    const l = Math.hypot(slope, 1);
    // Outward normal. The depth falls away from the middle of the groove, so the surface rises with x beyond it.
    let n: V = front ? [-slope / l, 0, 1 / l] : [-slope / l, 0, -1 / l];
    let c = -dot(v, n);
    if (c < 0) {
      n = [-n[0], 0, -n[2]];
      c = -c;
    }
    const [from, to] = inside ? [IOR, 1] : [1, IOR];
    if (random() < fresnel(c, from, to)) {
      v = [v[0] + 2 * c * n[0], v[1], v[2] + 2 * c * n[2]];
      p = [p[0] + v[0] * low, 0, p[2] + v[2] * low];
      p = [q[0] + n[0] * 1e-6, 0, q[2] + n[2] * 1e-6];
    } else {
      const k = from / to;
      const turned = Math.sqrt(1 - k * k * (1 - c * c));
      v = [k * v[0] + (k * c - turned) * n[0], k * v[1], k * v[2] + (k * c - turned) * n[2]];
      p = [q[0] - n[0] * 1e-6, 0, q[2] - n[2] * 1e-6];
      inside = !inside;
    }
  }
  return [0, 0, 0];
}

const RAYS = 6000;
for (const share of [0, 0.3, 0.68, 0.9]) {
  for (const [tilt, across] of [
    [0, 1],
    [35, 1],
    [35, 0],
    [60, 1],
    [60, 0],
  ] as const) {
    const s = Math.sin((tilt * Math.PI) / 180);
    const d: V = [across ? s : 0, across ? 0 : s, -Math.cos((tilt * Math.PI) / 180)];
    let straight = 0;
    let lost = 0;
    const moved: number[] = [];
    const back: number[] = [];
    for (let i = 0; i < RAYS; i++) {
      const out = trace(d, share, [random() * PITCH, random() * PITCH]);
      if (out[2] === 0) lost++;
      else if (out[2] > 0) back.push(out[0] / out[2]);
      else {
        const m = out[0] / -out[2] - d[0] / -d[2];
        if (Math.abs(m) < 0.02) straight++;
        else moved.push(m);
      }
    }
    const q = (list: number[]) =>
      [0.1, 0.3, 0.5, 0.7, 0.9]
        .map((f) => [...list].sort((a, b) => a - b)[Math.floor(f * list.length)]?.toFixed(2) ?? '-')
        .join(' ');
    const pc = (n: number) => `${((100 * n) / RAYS).toFixed(0)} %`.padStart(5);
    console.log(
      `groove ${share.toFixed(2)}, ${String(tilt).padStart(2)}° ${across ? 'across' : 'along '}:`,
      `straight ${pc(straight)}, deviated ${pc(moved.length)} (${q(moved)}), returned ${pc(back.length)} (${q(back)}), lost ${pc(lost)}`,
    );
  }
}
