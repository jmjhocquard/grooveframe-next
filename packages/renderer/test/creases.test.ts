import { describe, expect, it } from 'vitest';
import { creaseField } from '../src/film/creases.js';
import { type Crease, type CreasePoint, runs } from '../src/film/relief.js';

const options = { width: 315, height: 312, wrap: 1.8, amount: 1, seed: 4, mouth: 1 } as const;
const first = (c: Crease) => c.path[0] as CreasePoint;
const last = (c: Crease) => c.path[c.path.length - 1] as CreasePoint;
const length = (c: Crease) => runs(c.path)[c.path.length - 1] as number;
const broadest = (c: Crease) => Math.max(...c.path.map((point) => point[2]));
/** Pleats of the film itself. Welds, and the creases of the tab beside them, exist at any tension. */
const pleats = (creases: readonly Crease[]) =>
  creases.filter((c) => !c.haze && c.taper[0] !== 0.3 && broadest(c) < 1.6 && length(c) > 2);

describe('creaseField', () => {
  it('repeats for one seed and changes with another', () => {
    expect(creaseField(options)).toEqual(creaseField(options));
    expect(creaseField(options)).not.toEqual(creaseField({ ...options, seed: 5 }));
  });

  it('leaves the middle of the cover clear', () => {
    for (let seed = 0; seed < 12; seed++) {
      const middle = pleats(creaseField({ ...options, seed })).filter(({ path }) =>
        path.some(([x, y]) => Math.max(Math.abs(x), Math.abs(y)) < 90),
      );
      expect(middle.length).toBeLessThanOrEqual(4);
    }
  });

  it('gives nothing for a perfectly shrunk film and more for a looser one', () => {
    expect(creaseField({ ...options, amount: 0 })).toEqual([]);
    const [tight, loose] = [0.5, 1.6].map((amount) => pleats(creaseField({ ...options, amount })).length);
    expect(loose).toBeGreaterThan(2 * (tight as number));
  });

  it('is lopsided: one long edge is dense, the opposite one and the spine nearly clean', () => {
    for (let seed = 0; seed < 12; seed++) {
      const folds = pleats(creaseField({ ...options, seed })).filter((c) => length(c) > 5);
      const middle = (c: Crease) => c.path[c.path.length >> 1] as CreasePoint;
      const top = folds.filter((c) => middle(c)[1] > 125 && Math.abs(middle(c)[0]) < 110).length;
      const bottom = folds.filter((c) => middle(c)[1] < -125 && Math.abs(middle(c)[0]) < 110).length;
      const spine = folds.filter((c) => middle(c)[0] < -125 && Math.abs(middle(c)[1]) < 100).length;
      expect(Math.max(top, bottom), `seed ${seed}`).toBeGreaterThan(20);
      expect(Math.min(top, bottom), `seed ${seed}`).toBeLessThan(Math.max(top, bottom) / 3);
      expect(spine, `seed ${seed}`).toBeLessThan(Math.max(top, bottom) / 4);
    }
  });

  it('stays on the sheet and holds only finite numbers', () => {
    for (const amount of [0.3, 1, 2]) {
      for (const c of pleats(creaseField({ ...options, amount }))) {
        for (const [x, y, width] of c.path) {
          expect(Math.abs(x)).toBeLessThanOrEqual(options.width / 2 + options.wrap);
          expect(Math.abs(y)).toBeLessThanOrEqual(options.height / 2 + options.wrap);
          expect(width).toBeGreaterThan(0);
        }
        expect(Number.isFinite(c.slope)).toBe(true);
        // A point that repeats has no direction.
        runs(c.path).forEach((at, i, all) => {
          if (i > 0) expect(at).toBeGreaterThan(all[i - 1] as number);
        });
      }
    }
  });

  it('works for a 7 inch sleeve and for a mouth on the other side', () => {
    const small = creaseField({ ...options, width: 185, height: 185, mouth: -1 });
    const left = pleats(small).filter((c) => first(c)[0] < -45).length;
    const right = pleats(small).filter((c) => first(c)[0] > 45).length;
    expect(left).toBeGreaterThan(right);
  });

  it('gathers corner folds in a hub a few millimetres wide, not in one point', () => {
    for (let seed = 0; seed < 8; seed++) {
      const folds = pleats(creaseField({ ...options, seed }));
      const ends = folds.map(last).filter(([x, y]) => Math.abs(x) > 145 && Math.abs(y) > 143.5);
      const corners = new Map<string, CreasePoint[]>();
      for (const end of ends) {
        const key = `${Math.sign(end[0])}${Math.sign(end[1])}`;
        corners.set(key, [...(corners.get(key) ?? []), end]);
      }
      expect(corners.size, `seed ${seed}`).toBe(4);
      const strongest = [...corners.values()].sort((a, b) => b.length - a.length)[0] as CreasePoint[];
      expect(strongest.length).toBeGreaterThan(20);
      // No small spot takes more than a third of them.
      for (const [x, y] of strongest) {
        const close = strongest.filter((end) => Math.hypot(end[0] - x, end[1] - y) < 0.8).length;
        expect(close, `seed ${seed}`).toBeLessThan(strongest.length / 3);
      }
    }
  });

  it('bends the folds of a corner, and keeps those along an edge side by side', () => {
    const stray = (c: Crease) => {
      const [[ax, ay], [bx, by]] = [first(c), last(c)];
      const chord = Math.hypot(bx - ax, by - ay);
      const off = c.path.map(([x, y]) => Math.abs((x - ax) * (by - ay) - (y - ay) * (bx - ax)) / chord);
      return Math.max(...off) / length(c);
    };
    const median = (values: number[]) => values.sort((a, b) => a - b)[values.length >> 1] as number;
    for (let seed = 0; seed < 8; seed++) {
      const folds = pleats(creaseField({ ...options, seed })).filter((c) => length(c) > 8);
      const inCorner = folds.filter((c) => Math.abs(last(c)[0]) > 145 && Math.abs(last(c)[1]) > 143.5);
      const onEdge = folds.filter((c) => Math.abs(first(c)[1]) > 150 && Math.abs(first(c)[0]) < 110);
      expect(median(inCorner.map(stray)), `seed ${seed}`).toBeGreaterThan(0.02);
      expect(median(onEdge.map(stray)), `seed ${seed}`).toBeLessThan(0.02);
    }
  });

  it('draws strokes, not dimples, and steepens the streaks beside the mouth enough to reach a light', () => {
    for (let seed = 0; seed < 8; seed++) {
      const folds = pleats(creaseField({ ...options, seed }));
      for (const c of folds) expect(length(c)).toBeGreaterThan(8 * broadest(c));
      // They run out over the edge at the mouth, open there, and sink into the sheet at their other end.
      const streaks = folds.filter((c) => c.taper.includes(0.6) && c.taper.includes(0));
      for (const c of streaks) {
        const reach = Math.max(first(c)[0], last(c)[0]);
        expect(reach, `seed ${seed}`).toBeGreaterThan(options.width / 2 - 3.5);
        expect(Math.min(first(c)[0], last(c)[0])).toBeGreaterThan(105);
      }
      expect(streaks.length, `seed ${seed}`).toBeGreaterThan(20);
      // A flank is at most 0.58 times as steep as its crest value; from the mouth side the nearest light needs 0.33.
      expect(streaks.filter((c) => 0.58 * c.slope > 0.45).length).toBeGreaterThan(streaks.length / 2);
    }
  });

  it('closes two neighbouring edges with an unbroken weld', () => {
    const welds = creaseField(options).filter((c) => (c.haze ?? 0) > 0.1);
    expect(welds).toHaveLength(2);
    const [mouth, long] = welds as [Crease, Crease];
    expect(first(mouth)[1]).toBeCloseTo(-options.height / 2);
    expect(last(mouth)[1]).toBeCloseTo(options.height / 2);
    for (const [x] of mouth.path) expect(x).toBeGreaterThan(options.width / 2 - 3);
    expect(first(long)[0]).toBeCloseTo(-options.width / 2);
    expect(last(long)[0]).toBeCloseTo(options.width / 2);
  });
});
