import { describe, expect, it } from 'vitest';
import { createRandom } from '../src/internal.js';

describe('createRandom', () => {
  it('repeats for the same seed and differs for another', () => {
    const draw = (seed: number | string) => {
      const random = createRandom(seed);
      return Array.from({ length: 5 }, () => random.next());
    };
    expect(draw(7)).toEqual(draw(7));
    expect(draw(7)).not.toEqual(draw(8));
    expect(draw('blue')).toEqual(draw('blue'));
  });

  it('gives forks that do not depend on how much was drawn before', () => {
    const a = createRandom(3);
    const early = a.fork('creases').next();
    a.next();
    a.next();
    expect(a.fork('creases').next()).toBe(early);
    expect(a.fork('grain').next()).not.toBe(early);
  });

  it('is evenly spread, including for neighbouring seeds', () => {
    const buckets = new Array(10).fill(0);
    for (let seed = 0; seed < 10_000; seed++) buckets[createRandom(seed).int(10)]++;
    for (const count of buckets) expect(Math.abs(count - 1000)).toBeLessThan(130);
  });

  it('draws normal values with mean 0 and deviation 1', () => {
    const random = createRandom(1);
    const values = Array.from({ length: 20_000 }, () => random.normal());
    const mean = values.reduce((sum, value) => sum + value, 0) / values.length;
    const variance = values.reduce((sum, value) => sum + (value - mean) ** 2, 0) / values.length;
    expect(mean).toBeCloseTo(0, 1);
    expect(variance).toBeCloseTo(1, 1);
    expect(values.every(Number.isFinite)).toBe(true);
  });
});
