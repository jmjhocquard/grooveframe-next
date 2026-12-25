/** A flat face as the camera sees it: from millimetres on it to pixels on the screen, and back. */
export type Point = readonly [x: number, y: number];
export interface Plane {
  readonly toScreen: (point: Point) => Point;
  readonly toFace: (point: Point) => Point;
}

type Nine = readonly [number, number, number, number, number, number, number, number, number];
const through =
  (m: Nine) =>
  ([x, y]: Point): Point => {
    const w = m[6] * x + m[7] * y + m[8];
    return [(m[0] * x + m[1] * y + m[2]) / w, (m[3] * x + m[4] * y + m[5]) / w];
  };

/** Solves equations by elimination, the largest number first. Nothing where they do not say enough. */
function solve(rows: number[][]): number[] | undefined {
  const n = rows.length;
  for (let i = 0; i < n; i++) {
    let best = i;
    for (let j = i + 1; j < n; j++)
      if (Math.abs(rows[j]?.[i] ?? 0) > Math.abs(rows[best]?.[i] ?? 0)) best = j;
    const row = rows[best] as number[];
    rows[best] = rows[i] as number[];
    rows[i] = row;
    const lead = row[i] as number;
    if (Math.abs(lead) < 1e-9) return undefined;
    for (let j = 0; j < n; j++) {
      const other = rows[j] as number[];
      const share = (other[i] as number) / lead;
      if (j !== i && share)
        for (let k = i; k <= n; k++) other[k] = (other[k] as number) - share * (row[k] as number);
    }
  }
  return rows.map((row, i) => (row[n] as number) / (row[i] as number));
}

/**
 * Finds the plane from places that are known on both sides. Four that do not lie on one line are enough, because a camera
 * keeps straight lines straight; with more of them the small errors even out.
 */
export function planeFrom(pairs: readonly (readonly [face: Point, screen: Point])[]): Plane | undefined {
  if (pairs.length < 4) return undefined;
  // Numbers around one keep the equations well behaved.
  const middle = [0, 1].map(
    (k) => pairs.reduce((sum, [, at]) => sum + (at[k] as number), 0) / pairs.length,
  ) as [number, number];
  const SCALE = 100;
  const rows = Array.from({ length: 8 }, () => new Array<number>(9).fill(0));
  const add = (line: readonly number[]) => {
    for (let i = 0; i < 8; i++)
      for (let k = 0; k < 9; k++)
        (rows[i] as number[])[k] = (rows[i]?.[k] as number) + (line[i] as number) * (line[k] as number);
  };
  for (const [face, screen] of pairs) {
    const [x, y] = [face[0] / SCALE, face[1] / SCALE];
    const [u, v] = [(screen[0] - middle[0]) / SCALE, (screen[1] - middle[1]) / SCALE];
    add([x, y, 1, 0, 0, 0, -u * x, -u * y, u]);
    add([0, 0, 0, x, y, 1, -v * x, -v * y, v]);
  }
  const found = solve(rows);
  if (!found?.every(Number.isFinite)) return undefined;
  const [a, b, c, d, e, f, g, h] = found as [number, number, number, number, number, number, number, number];
  const forth = through([a, b, c, d, e, f, g, h, 1]);
  const back = through([
    e - f * h,
    c * h - b,
    b * f - c * e,
    f * g - d,
    a - c * g,
    c * d - a * f,
    d * h - e * g,
    b * g - a * h,
    a * e - b * d,
  ]);
  return {
    toScreen: ([x, y]) => {
      const [u, v] = forth([x / SCALE, y / SCALE]);
      return [u * SCALE + middle[0], v * SCALE + middle[1]];
    },
    toFace: ([u, v]) => {
      const [x, y] = back([(u - middle[0]) / SCALE, (v - middle[1]) / SCALE]);
      return [x * SCALE, y * SCALE];
    },
  };
}
