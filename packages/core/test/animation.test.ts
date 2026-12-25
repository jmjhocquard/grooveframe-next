import { describe, expect, it } from 'vitest';
import {
  ANIMATION_NAMES,
  animationFits,
  buildPackage,
  createAnimation,
  frame,
  type GrooveframeInput,
  parseConfig,
  placeParts,
  poseAt,
  posesOf,
  possiblePose,
  turnPoint,
} from '../src/internal.js';

const scene = (input: GrooveframeInput) => parseConfig(input).config;
const scenes = [
  scene({}),
  scene({ size: 7, camera: { preset: 'rear' } }),
  scene({ packaging: { type: 'gatefold' }, camera: { preset: 'front' } }),
  scene({ packaging: { type: 'box' }, records: [{}, {}] }),
  scene({ packaging: { type: 'none' }, inner: { type: 'none' } }),
];

describe('createAnimation', () => {
  it('gives timelines that the format accepts unchanged', () => {
    for (const config of scenes) {
      for (const name of ANIMATION_NAMES) {
        const animation = createAnimation(name, config);
        const parsed = parseConfig({ animation });
        expect(parsed.issues, name).toEqual([]);
        expect(parsed.config.animation, name).toEqual(animation);
        for (const clip of animation.clips)
          expect(clip.start + clip.duration, name).toBeLessThanOrEqual(animation.duration + 1e-9);
      }
    }
  });

  it('closes its loops without a jump, whole turns aside', () => {
    for (const config of scenes) {
      for (const name of ANIMATION_NAMES) {
        const animation = createAnimation(name, config);
        if (!animation.loop) continue;
        const [first, last] = [0, animation.duration - 1e-7].map((t) => poseAt({ ...config, animation }, t));
        for (const [key, value] of Object.entries(first as object)) {
          const end = (last as unknown as Record<string, number>)[key] as number;
          const gap =
            key === 'yaw' || key === 'spin'
              ? Math.abs(((((end - value) % 360) + 540) % 360) - 180)
              : Math.abs(end - value);
          expect(gap, `${name} ${key}`).toBeLessThan(1e-3);
        }
      }
    }
  });

  it('scales with speed and duration, and starts from the view of the scene', () => {
    const config = scene({ pose: { yaw: 35 } });
    expect(createAnimation('turntable', config, { speed: 2 }).duration).toBe(6);
    const slow = createAnimation('turntable', config, { duration: 30 });
    expect(slow.duration).toBe(30);
    expect(poseAt({ ...config, animation: slow }, 0).yaw).toBe(35);
    expect(poseAt({ ...config, animation: slow }, 15).yaw).toBeCloseTo(215);
    expect(createAnimation('turntable', config, { speed: 0 }).duration).toBeLessThanOrEqual(600);
  });

  it('plays backwards: every pose is the one of the mirrored moment', () => {
    for (const name of ANIMATION_NAMES) {
      const config = scenes[2] as (typeof scenes)[number];
      const [there, back] = (['forward', 'reverse'] as const).map((direction) =>
        createAnimation(name, config, { direction, loop: false }),
      );
      for (const share of [0.07, 0.31, 0.5, 0.77, 0.96]) {
        const a = poseAt({ ...config, animation: there as never }, share * (there?.duration ?? 0));
        const b = poseAt({ ...config, animation: back as never }, (1 - share) * (there?.duration ?? 0));
        for (const [key, value] of Object.entries(a))
          expect((b as unknown as Record<string, number>)[key], `${name} ${key}`).toBeCloseTo(value, 5);
      }
    }
  });

  it('takes one easing for everything', () => {
    const { clips } = createAnimation('reveal', undefined, { ease: 'linear' });
    expect(new Set(clips.map((clip) => clip.ease))).toEqual(new Set(['linear']));
  });

  it('knows which movements a scene allows', () => {
    const fits = (name: (typeof ANIMATION_NAMES)[number], input: GrooveframeInput) =>
      animationFits(name, scene(input));
    expect(fits('extract', {})).toBe(true);
    expect(fits('extract', { film: { enabled: true } })).toBe(false);
    expect(fits('extract', { film: { enabled: true, opened: 1 } })).toBe(true);
    expect(fits('open-close', {})).toBe(false);
    expect(fits('open-close', { packaging: { type: 'gatefold' } })).toBe(true);
    expect(fits('explode', { packaging: { type: 'none' } })).toBe(false);
    expect(fits('turntable', { film: { enabled: true } })).toBe(true);
  });
});

describe('framing of a movement', () => {
  it('knows a short movement in a long animation', () => {
    const clip = { target: 'record', ease: 'smooth' } as const;
    const long = scene({
      animation: {
        duration: 60,
        clips: [
          { ...clip, start: 9.8, duration: 0.6, from: 0, to: 1 },
          { ...clip, start: 10.9, duration: 0.6, from: 1, to: 0 },
        ],
      },
    });
    expect(Math.max(...posesOf(long).map(({ record }) => record))).toBe(1);
  });

  it('keeps every pose inside the picture', () => {
    for (const config of scenes) {
      const pkg = buildPackage(config);
      for (const name of ['turntable', 'reveal', 'explode', 'open-close', 'extract'] as const) {
        const moving = { ...config, animation: createAnimation(name, config) };
        const rest = possiblePose(moving, poseAt(moving, 0)).pose;
        const { target, distance } = frame(pkg, moving, rest, 1.4, 0.1, posesOf(moving));
        const tan = Math.tan((config.camera.fov * Math.PI) / 360);
        for (const pose of posesOf(moving, 45)) {
          const placed = placeParts(pkg, moving, pose);
          for (const part of pkg.parts) {
            const at = placed.get(part.id);
            const { x, y } = part.blocks;
            for (const [sx, sy] of [
              [1, 0],
              [-1, 0],
              [0, 1],
              [0, -1],
            ] as const) {
              const turn = at?.turn ?? 0;
              const p = turnPoint(
                [
                  (at?.x ?? 0) + Math.cos(turn) * sx * x,
                  (at?.y ?? 0) + sy * y,
                  (at?.z ?? 0) - Math.sin(turn) * sx * x,
                ],
                pose,
              );
              const depth = target[2] + distance - p[2];
              expect(Math.abs(p[0] - target[0]) / (depth * tan * 1.4), `${name} ${part.id}`).toBeLessThan(
                0.86,
              );
              expect(Math.abs(p[1] - target[1]) / (depth * tan), `${name} ${part.id}`).toBeLessThan(0.86);
            }
          }
        }
      }
    }
  });
});

it('takes a scene in short or in full and gives the same movement', () => {
  const short: GrooveframeInput = { size: 7, camera: { preset: 'rear' }, pose: { pitch: 9 } };
  for (const name of ANIMATION_NAMES) {
    expect(createAnimation(name, short)).toEqual(createAnimation(name, scene(short)));
    expect(animationFits(name, short)).toBe(animationFits(name, scene(short)));
  }
});
