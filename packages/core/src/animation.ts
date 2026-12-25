import type { ClipConfig, GrooveframeConfig, GrooveframeInput } from './config.js';
import { parseConfig } from './config.js';
import { basePose, type Pose } from './stage.js';

export type AnimationConfig = GrooveframeConfig['animation'];
type Target = ClipConfig['target'];

export interface AnimationOptions {
  /** Seconds. Every animation has a length that suits it. */
  readonly duration?: number;
  /** 2 is twice as fast. Applied to `duration`. */
  readonly speed?: number;
  /** `reverse` plays the movement backwards: a turntable turns the other way, an extraction becomes an insertion. */
  readonly direction?: 'forward' | 'reverse';
  /** The same easing for every movement. */
  readonly ease?: ClipConfig['ease'];
  readonly loop?: boolean;
}

/** One value over time: pairs of a second and a value, joined by eased movements. */
const track = (target: Target, ease: ClipConfig['ease'], ...keys: [number, number][]): ClipConfig[] =>
  keys.slice(1).flatMap(([end, to], i) => {
    const [start, from] = keys[i] as [number, number];
    // Where the value rests, the end of the movement before holds it.
    return from === to && i > 0 ? [] : [{ target, start, duration: end - start, from, to, ease }];
  });

interface Scene {
  readonly pose: Pose;
  /** The angle that mirrors the starting view: from one three-quarter view to the other. */
  readonly mirrored: number;
  /** Half the width of the cover, about, in millimetres. */
  readonly half: number;
}

interface Recipe {
  readonly label: string;
  readonly duration: number;
  readonly loop: boolean;
  /** What has to be possible for the movement to show anything. */
  readonly needs?: 'contents' | 'fold' | 'layers';
  clips(scene: Scene): ClipConfig[];
}

const recipe = (value: Recipe) => value;
const RECIPES = {
  turntable: recipe({
    label: 'Turntable',
    duration: 12,
    loop: true,
    clips: ({ pose }) => track('yaw', 'linear', [0, pose.yaw], [12, pose.yaw + 360]),
  }),
  showcase: recipe({
    label: 'Slow showcase',
    duration: 16,
    loop: true,
    clips: ({ pose, mirrored }) => [
      ...track('yaw', 'smooth', [0, pose.yaw], [8, mirrored], [16, pose.yaw]),
      ...track('pitch', 'smooth', [0, pose.pitch], [8, pose.pitch + 7], [16, pose.pitch]),
      ...track(
        'zoom',
        'smooth',
        [0, pose.zoom],
        [4, pose.zoom * 1.12],
        [8, pose.zoom],
        [12, pose.zoom * 1.12],
        [16, pose.zoom],
      ),
    ],
  }),
  sway: recipe({
    label: 'Sway',
    duration: 8,
    loop: true,
    clips: ({ pose, mirrored }) => track('yaw', 'smooth', [0, pose.yaw], [4, mirrored], [8, pose.yaw]),
  }),
  'front-to-back': recipe({
    label: 'Front to back',
    duration: 9,
    loop: true,
    clips: ({ pose: { yaw } }) =>
      track('yaw', 'smooth', [0, yaw], [1, yaw], [4, yaw + 180], [5.5, yaw + 180], [8.5, yaw + 360]),
  }),
  'sleeve-reveal': recipe({
    label: 'Sleeve reveal',
    duration: 5,
    loop: false,
    clips: ({ pose }) => [
      ...track('yaw', 'out', [0, pose.yaw + 92], [4.4, pose.yaw]),
      ...track('pitch', 'smooth', [0, pose.pitch - 6], [4.4, pose.pitch]),
      ...track('zoom', 'smooth', [0, pose.zoom * 1.25], [5, pose.zoom]),
    ],
  }),
  extract: recipe({
    label: 'Record slides out',
    duration: 4,
    loop: false,
    needs: 'contents',
    clips: () => [
      ...track('record', 'smooth', [0.3, 0], [3.4, 1]),
      ...track('spin', 'smooth', [0.3, 0], [4, -200]),
    ],
  }),
  insert: recipe({
    label: 'Record slides in',
    duration: 4,
    loop: false,
    needs: 'contents',
    clips: () => [
      ...track('record', 'smooth', [0.6, 1], [3.7, 0]),
      ...track('spin', 'smooth', [0, 0], [3.7, 200]),
    ],
  }),
  reveal: recipe({
    label: 'Record out and back',
    duration: 9,
    loop: true,
    needs: 'contents',
    clips: ({ pose: { yaw } }) => [
      ...track('record', 'smooth', [0.6, 0], [3.4, 1], [5.4, 1], [8.2, 0]),
      ...track('spin', 'smooth', [0.6, 0], [8.4, -720]),
      ...track('yaw', 'smooth', [0, yaw], [4.5, yaw - 16], [9, yaw]),
    ],
  }),
  'open-close': recipe({
    label: 'Open and close',
    duration: 9,
    loop: true,
    needs: 'fold',
    clips: ({ pose }) => [
      ...track('open', 'smooth', [0.5, 0], [3.5, 0.95], [5.5, 0.95], [8.5, 0]),
      ...track('pitch', 'smooth', [0, pose.pitch], [4.5, pose.pitch + 12], [9, pose.pitch]),
    ],
  }),
  explode: recipe({
    label: 'Exploded and back',
    duration: 9,
    loop: true,
    needs: 'layers',
    clips: ({ pose: { yaw } }) => [
      ...track('explode', 'smooth', [0.4, 0], [4, 1], [5.2, 1], [8.6, 0]),
      ...track('yaw', 'smooth', [0, yaw], [4.5, yaw + 14], [9, yaw]),
    ],
  }),
  assemble: recipe({
    label: 'Assembly',
    duration: 7,
    loop: false,
    needs: 'layers',
    clips: ({ pose: { yaw } }) => [
      ...track('explode', 'smooth', [0.4, 1], [5.4, 0]),
      ...track('yaw', 'smooth', [0, yaw + 24], [7, yaw]),
    ],
  }),
  details: recipe({
    label: 'Close-ups',
    duration: 18,
    loop: true,
    clips: ({ pose, half }) => {
      const [zoom, far] = [pose.zoom * 3.6, 0.62 * half];
      return [
        // Out of the whole picture into one corner, across to the opposite one, and back.
        ...track('zoom', 'smooth', [0.8, pose.zoom], [4, zoom], [14, zoom], [17.2, pose.zoom]),
        ...track(
          'panX',
          'smooth',
          [0.8, pose.panX],
          [4, pose.panX - far],
          [7, pose.panX - far * 0.9],
          [11, pose.panX + far * 0.9],
          [14, pose.panX + far],
          [17.2, pose.panX],
        ),
        ...track(
          'panY',
          'smooth',
          [0.8, pose.panY],
          [4, pose.panY - far],
          [7, pose.panY - far * 0.8],
          [11, pose.panY + far * 0.8],
          [14, pose.panY + far],
          [17.2, pose.panY],
        ),
        ...track('yaw', 'smooth', [0, pose.yaw], [9, pose.yaw - 12], [18, pose.yaw]),
      ];
    },
  }),
  'record-spin': recipe({
    label: 'Record at 33⅓',
    duration: 1.8,
    loop: true,
    clips: ({ pose }) => track('spin', 'linear', [0, pose.spin], [1.8, pose.spin - 360]),
  }),
} as const satisfies Record<string, Recipe>;

export type AnimationName = keyof typeof RECIPES;
export const ANIMATION_NAMES = Object.keys(RECIPES) as readonly AnimationName[];
export const animationLabel = (name: AnimationName): string => RECIPES[name].label;

const REVERSED: Partial<Record<ClipConfig['ease'], ClipConfig['ease']>> = { in: 'out', out: 'in' };

/**
 * A ready-made animation for a scene. It starts from the scene's own view and fits its size, so the same name gives a
 * fitting movement for a 7 inch single and for a box. The scene may be written in short or in full.
 */
export function createAnimation(
  name: AnimationName,
  scene: GrooveframeInput = {},
  options: AnimationOptions = {},
): AnimationConfig {
  if (!Object.hasOwn(RECIPES, name))
    throw new RangeError(`There is no animation "${name}". Known are: ${ANIMATION_NAMES.join(', ')}.`);
  const recipe: Recipe = RECIPES[name];
  const { config } = parseConfig(scene);
  const pose = basePose(config);
  // Seen from the front or the back, whichever is nearer.
  const middle = Math.round(pose.yaw / 180) * 180;
  const off = Math.abs(pose.yaw - middle) < 10 ? -24 : pose.yaw - middle;
  const { speed = 1, direction = 'forward', ease, loop = recipe.loop } = options;
  const wanted = (options.duration ?? recipe.duration) / speed;
  // The limits of the format.
  const duration = Math.min(Math.max(Number.isFinite(wanted) ? wanted : recipe.duration, 0.1), 600);
  const scale = duration / recipe.duration;
  const clips = recipe
    .clips({ pose, mirrored: middle - off, half: config.size * 12.7 + 5 })
    .map((clip): ClipConfig => {
      const turned: ClipConfig =
        direction === 'reverse'
          ? {
              ...clip,
              start: recipe.duration - clip.start - clip.duration,
              from: clip.to,
              to: clip.from,
              ease: REVERSED[clip.ease] ?? clip.ease,
            }
          : clip;
      return {
        ...turned,
        start: Math.max(turned.start * scale, 0),
        duration: Math.max(turned.duration * scale, 0.01),
        ease: ease ?? turned.ease,
      };
    })
    .sort((a, b) => a.start - b.start);
  return { duration, loop, clips };
}

/** Whether an animation shows anything on this scene: sealed film, for example, holds the record in its sleeve. */
export function animationFits(name: AnimationName, scene: GrooveframeInput): boolean {
  const { needs }: Recipe = RECIPES[name];
  if (!needs) return true;
  const { config } = parseConfig(scene);
  const { type } = config.packaging;
  const sealed = type !== 'none' && config.film.enabled && config.film.opened < 0.3;
  if (sealed) return false;
  if (needs === 'fold') return type === 'gatefold' || type === 'box';
  if (needs === 'layers') return type !== 'none' || config.records.length > 1;
  return type !== 'none' || config.inner.type !== 'none';
}
