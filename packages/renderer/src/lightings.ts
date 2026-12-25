import type { GrooveframeConfig, SoftboxConfig } from '@grooveframe/core';
import type { Softbox, Studio } from './studio.js';

const warm = [1, 0.95, 0.87] as const;
const cool = [0.9, 0.95, 1] as const;

/**
 * Lights are placed around a product that turns in front of a fixed camera. Flat film and board mirror a level band of
 * the room as they turn, so bright lights in that band are narrow and everything else there is dim: folds and grooves catch
 * the light while the artwork keeps its colour.
 */
export const LIGHTINGS: Readonly<Record<Exclude<GrooveframeConfig['lighting']['preset'], 'custom'>, Studio>> =
  {
    studio: {
      softboxes: [
        { position: [0, 1250, 900], width: 1700, height: 1000, intensity: 1.2, falloff: 0.6, feather: 0.25 },
        // Tall and narrow, reaching down to the level of the product: folds that run up a cover tilt only sideways and see
        // nothing above that level. A cover turned towards one shows it as a bright patch with an edge.
        {
          position: [-850, 330, 660],
          width: 210,
          height: 640,
          intensity: 17,
          falloff: 0.4,
          feather: 0.045,
          color: warm,
        },
        {
          position: [860, 300, 650],
          width: 170,
          height: 580,
          intensity: 14,
          falloff: 0.4,
          feather: 0.045,
          color: cool,
        },
        {
          position: [-760, -560, 720],
          width: 340,
          height: 260,
          intensity: 8,
          falloff: 0.4,
          feather: 0.06,
          color: warm,
        },
        {
          position: [730, -580, 720],
          width: 340,
          height: 280,
          intensity: 8,
          falloff: 0.4,
          feather: 0.06,
          color: cool,
        },
        // Behind the product: mirrored only by covers at a glancing angle, where film shines most.
        {
          position: [-900, 260, -560],
          width: 300,
          height: 620,
          intensity: 1.3,
          falloff: 0.5,
          feather: 0.2,
          color: warm,
        },
        {
          position: [900, 240, -560],
          width: 300,
          height: 620,
          intensity: 1.3,
          falloff: 0.5,
          feather: 0.2,
          color: cool,
        },
      ],
      roomTop: [0.13, 0.13, 0.137],
      roomBottom: [0.04, 0.0385, 0.037],
      white: 0.92,
    },
    window: {
      softboxes: [
        {
          position: [-1150, 620, 780],
          width: 520,
          height: 820,
          intensity: 6,
          falloff: 0.35,
          feather: 0.06,
          color: [0.88, 0.94, 1],
        },
        {
          position: [-1420, 560, 260],
          width: 520,
          height: 820,
          intensity: 5,
          falloff: 0.35,
          feather: 0.06,
          color: [0.88, 0.94, 1],
        },
        {
          position: [900, 700, 900],
          width: 900,
          height: 700,
          intensity: 0.7,
          falloff: 0.7,
          feather: 0.6,
          color: [1, 0.9, 0.78],
        },
        { position: [0, 1500, 400], width: 1600, height: 900, intensity: 0.5, falloff: 0.7, feather: 0.6 },
      ],
      roomTop: [0.17, 0.17, 0.175],
      roomBottom: [0.09, 0.08, 0.07],
      white: 0.88,
    },
    overhead: {
      softboxes: [
        { position: [0, 1350, 560], width: 1500, height: 800, intensity: 4, falloff: 0.5, feather: 0.1 },
        { position: [0, -900, 900], width: 1200, height: 300, intensity: 1.1, falloff: 0.7, feather: 0.4 },
        { position: [-1100, 700, 500], width: 260, height: 700, intensity: 2.5, falloff: 0.6, feather: 0.2 },
        { position: [1100, 700, 500], width: 260, height: 700, intensity: 2.5, falloff: 0.6, feather: 0.2 },
      ],
      roomTop: [0.1, 0.1, 0.105],
      roomBottom: [0.05, 0.05, 0.05],
      white: 0.82,
    },
    rim: {
      softboxes: [
        {
          position: [-1050, 420, 330],
          width: 200,
          height: 1300,
          intensity: 9,
          falloff: 0.4,
          feather: 0.08,
          color: [0.82, 0.9, 1],
        },
        {
          position: [1050, 420, 330],
          width: 200,
          height: 1300,
          intensity: 9,
          falloff: 0.4,
          feather: 0.08,
          color: [1, 0.9, 0.78],
        },
        { position: [0, 1300, 300], width: 1200, height: 260, intensity: 7, falloff: 0.5, feather: 0.1 },
        { position: [0, 700, 1500], width: 700, height: 500, intensity: 0.8, falloff: 0.7, feather: 0.4 },
      ],
      roomTop: [0.035, 0.036, 0.04],
      roomBottom: [0.012, 0.012, 0.012],
      white: 0.55,
    },
    gallery: {
      softboxes: [-660, -220, 220, 660].map((x) => ({
        position: [x, 1150, 760] as const,
        width: 330,
        height: 330,
        intensity: 5,
        falloff: 0.5,
        feather: 0.3,
        color: [1, 0.94, 0.85] as const,
      })),
      roomTop: [0.2, 0.195, 0.19],
      roomBottom: [0.11, 0.105, 0.1],
      white: 0.8,
    },
  };

const linear = (value: number) => (value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4);
/** An sRGB hex colour as linear light. */
export const linearColor = (hex: string): [number, number, number] => {
  const n = Number.parseInt(hex.slice(1), 16);
  return [linear(((n >> 16) & 255) / 255), linear(((n >> 8) & 255) / 255), linear((n & 255) / 255)];
};

const fromConfig = (box: SoftboxConfig): Softbox => ({
  ...box,
  position: [box.position.x, box.position.y, box.position.z],
  color: linearColor(box.color),
});

/** The lights a configuration asks for. */
export function studioFor({ lighting }: GrooveframeConfig): Studio {
  const base = lighting.preset === 'custom' ? LIGHTINGS.studio : LIGHTINGS[lighting.preset];
  const softboxes =
    lighting.preset === 'custom' && lighting.softboxes.length
      ? lighting.softboxes.map(fromConfig)
      : base.softboxes;
  const angle = (lighting.rotation * Math.PI) / 180;
  const [c, s] = [Math.cos(angle), Math.sin(angle)];
  const room = (color: readonly [number, number, number]) =>
    color.map((value) => Math.min(value * lighting.room, 0.8)) as [number, number, number];
  return {
    white: base.white,
    roomTop: room(base.roomTop),
    roomBottom: room(base.roomBottom),
    softboxes: softboxes.map((box) => {
      const [x, y, z] = box.position;
      return { ...box, position: [c * x + s * z, y, -s * x + c * z] };
    }),
  };
}
