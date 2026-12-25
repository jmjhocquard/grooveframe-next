import { ANIMATION_NAMES, createAnimation, parseConfig } from '@grooveframe/core';
import { expect, it } from 'vitest';
import { closes, momentsOf } from '../src/view.js';

it('spaces the pictures of a loop evenly and leaves out the one that would repeat the first', () => {
  expect(momentsOf({ duration: 2, loop: true, clips: [] }, 4)).toEqual([
    0, 0.25, 0.5, 0.75, 1, 1.25, 1.5, 1.75,
  ]);
  // 1.8 s at 25 pictures a second: 45 pictures, still without a jump at the seam.
  const odd = momentsOf({ duration: 1.79, loop: true, clips: [] }, 25);
  expect(1.79 - (odd.at(-1) as number)).toBeCloseTo((odd[1] as number) - (odd[0] as number));
});

it('ends a single run on its last pose', () => {
  const moments = momentsOf({ duration: 3, loop: false, clips: [] }, 10);
  expect(moments).toHaveLength(31);
  expect(moments.at(-1)).toBe(3);
});

it('knows the loops that jump back to their start', () => {
  const looped = (name: (typeof ANIMATION_NAMES)[number]) => {
    const scene = { packaging: { type: 'gatefold' } } as const;
    return closes(parseConfig({ ...scene, animation: createAnimation(name, scene, { loop: true }) }).config);
  };
  expect(ANIMATION_NAMES.filter((name) => !looped(name))).toEqual([
    'sleeve-reveal',
    'extract',
    'insert',
    'assemble',
  ]);
});
