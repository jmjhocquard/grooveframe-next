import { describe, expect, it } from 'vitest';
import { Pace } from '../src/pace.js';

/** Draws for some seconds on a device that needs `cost(scale)` milliseconds a picture and shows one every `beat`. */
const draw = (pace: Pace, seconds: number, cost: (scale: number) => number, beat = 1000 / 60) => {
  const scales: number[] = [];
  for (let time = 0; time < seconds * 1000; ) {
    const step = Math.max(Math.ceil(cost(pace.scale) / beat - 1e-6), 1) * beat;
    pace.step(step);
    scales.push(pace.scale);
    time += step;
  }
  return scales;
};
/** Every pixel costs the same, and some work does not depend on them. */
const device =
  (full: number, fixed = 1) =>
  (scale: number) =>
    fixed + (full - fixed) * scale * scale;

describe('the number of pixels while something moves', () => {
  it('stays full on a device that keeps up', () => {
    const pace = new Pace();
    expect(Math.min(...draw(pace, 5, device(9)))).toBe(1);
  });

  it('falls until the device keeps up, and no further', () => {
    const pace = new Pace();
    draw(pace, 5, device(30));
    expect(pace.scale).toBeLessThan(0.75);
    expect(pace.scale).toBeGreaterThan(0.5);
  });

  it('falls lowest without a graphics processor', () => {
    const pace = new Pace();
    draw(pace, 20, device(900, 20));
    expect(pace.scale).toBeCloseTo(0.3);
  });

  it('comes back to full where the system shows 30 pictures a second, whatever is drawn', () => {
    const pace = new Pace();
    const scales = draw(pace, 5, device(9), 1000 / 30);
    expect(Math.min(...scales)).toBeLessThan(1);
    expect(scales.slice(-60).every((scale) => scale === 1)).toBe(true);
    // And it does not try again.
    expect(Math.min(...draw(pace, 60, device(9), 1000 / 30))).toBe(1);
  });

  it('still falls at 30 pictures a second when the device becomes slower than that', () => {
    const pace = new Pace();
    draw(pace, 5, device(9), 1000 / 30);
    draw(pace, 10, device(90), 1000 / 30);
    expect(pace.scale).toBeLessThan(0.7);
  });

  it('is not changed by one long wait, such as a hidden tab', () => {
    const pace = new Pace();
    for (let i = 0; i < 40; i++) pace.step(i % 10 === 5 ? 5000 : 16);
    expect(pace.scale).toBe(1);
  });

  it('is full again within seconds after a slow start on a fast device', () => {
    const pace = new Pace();
    for (let i = 0; i < 6; i++) pace.step(150);
    expect(pace.scale).toBeLessThan(1);
    draw(pace, 6, device(9));
    expect(pace.scale).toBe(1);
  });

  it('tries more pixels ever more rarely where they are too many', () => {
    const pace = new Pace();
    const changes = (scales: number[]) =>
      scales.filter((scale, i) => i > 0 && scale !== scales[i - 1]).length;
    draw(pace, 60, device(30));
    expect(changes(draw(pace, 60, device(30)))).toBeLessThanOrEqual(4);
  });

  it('notices a slow device again after the limit of 30 pictures a second has gone', () => {
    const pace = new Pace();
    draw(pace, 5, device(9), 1000 / 30);
    draw(pace, 5, device(9));
    draw(pace, 5, device(30));
    expect(pace.scale).toBeLessThan(0.75);
  });
});
