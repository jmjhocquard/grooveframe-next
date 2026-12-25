import { describe, expect, it } from 'vitest';
import { type Point, planeFrom } from '../src/document/plane.js';

/** A camera half a metre in front of a face that is turned away from it, as pixels on a stage. */
const seen = ([x, y]: Point, yaw = 0.6): Point => {
  const depth = 500 + x * Math.sin(yaw);
  return [400 + (900 * x * Math.cos(yaw)) / depth, 300 - (900 * y) / depth];
};
const corners: Point[] = [
  [-150, -150],
  [150, -150],
  [150, 150],
  [-150, 150],
];
const near = (a: Point | undefined, b: Point) => {
  expect(a?.[0]).toBeCloseTo(b[0], 4);
  expect(a?.[1]).toBeCloseTo(b[1], 4);
};

describe('the plane of a face', () => {
  it('leads from millimetres to the screen and back, in perspective', () => {
    const plane = planeFrom(corners.map((at) => [at, seen(at)] as const));
    for (const at of [
      [0, 0],
      [90, 90],
      [-140, 20],
    ] as Point[]) {
      near(plane?.toScreen(at), seen(at));
      near(plane?.toFace(seen(at)), at);
    }
  });

  it('is found from many places as well as from four', () => {
    const many = Array.from(
      { length: 49 },
      (_, i): Point => [((i % 7) - 3) * 40, (Math.floor(i / 7) - 3) * 40],
    );
    const plane = planeFrom(many.map((at) => [at, seen(at, -1.1)] as const));
    near(plane?.toScreen([60, -75]), seen([60, -75], -1.1));
  });

  it('is nothing where too little of the face is seen', () => {
    expect(planeFrom(corners.slice(1).map((at) => [at, seen(at)] as const))).toBeUndefined();
    const line = [-90, -30, 30, 90].map((x): Point => [x, 0]);
    expect(planeFrom(line.map((at) => [at, seen(at)] as const))).toBeUndefined();
  });
});
