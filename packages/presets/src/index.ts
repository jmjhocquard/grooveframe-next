import { createAnimation, type GrooveframeInput } from '@grooveframe/core';

export interface Preset {
  readonly id: string;
  readonly title: string;
  /** What the preset shows off, in one sentence. */
  readonly about: string;
  /** The scene. Its images are named relative to the artwork folder; `presetConfig` makes them absolute. */
  readonly config: GrooveframeInput;
}

type Art = NonNullable<GrooveframeInput['artwork']>;
/** The artwork every release has: both covers, the spine and two labels. */
const release = (name: string, more: Art = {}): Art => ({
  front: { src: `${name}/front.svg` },
  back: { src: `${name}/back.svg` },
  spine: { src: `${name}/spine.svg` },
  labelA: { src: `${name}/label-a.svg` },
  labelB: { src: `${name}/label-b.svg` },
  ...more,
});

export const PRESETS: readonly Preset[] = [
  {
    id: 'sealed',
    title: 'New and sealed',
    about: 'A dark cover in shrink-wrap with a glossy sticker on the film.',
    config: {
      seed: 4,
      packaging: { finish: 'satin', wear: 0 },
      artwork: release('shade'),
      film: { enabled: true, tension: 0.62 },
      stickers: [
        {
          name: 'Hype sticker',
          src: 'shade/sticker.svg',
          material: 'gloss',
          color: '#f0b06c',
          lift: 0.4,
          x: -104,
          y: 108,
          width: 58,
          rotation: 8,
        },
      ],
      background: { color: '#b9b6b0' },
      camera: { preset: 'three-quarter' },
    },
  },
  {
    id: 'splatter',
    title: 'Splatter pressing',
    about: 'The record half out of a glossy sleeve, splattered in the colours of the cover.',
    config: {
      seed: 12,
      packaging: { finish: 'gloss' },
      artwork: release('signal'),
      records: [
        {
          pattern: 'splatter',
          colors: [{ color: '#efe3c8' }, { color: '#c93a22' }, { color: '#182541' }, { color: '#e5a32c' }],
          amount: 0.55,
        },
      ],
      background: { color: '#d9cfba' },
      camera: { preset: 'partly-out' },
    },
  },
  {
    id: 'grooves',
    title: 'Black vinyl, close up',
    about: 'A black record from close by, with its grooves and the quiet bands between the songs.',
    config: {
      seed: 7,
      packaging: { finish: 'satin' },
      artwork: release('shade'),
      background: { color: '#34353a' },
      camera: { preset: 'groove-macro' },
      pose: { zoom: 3.4 },
    },
  },
  {
    id: 'uncoated',
    title: 'Uncoated board',
    about: 'Matt, open board and a marbled record, in the light of a window.',
    config: {
      seed: 8,
      packaging: { finish: 'uncoated', wear: 0.3 },
      artwork: release('paper'),
      records: [
        {
          pattern: 'marble',
          colors: [{ color: '#27494d' }, { color: '#9db7ad' }, { color: '#ece4d3' }],
          amount: 0.5,
        },
      ],
      lighting: { preset: 'window' },
      background: { color: '#cfd3cd' },
      camera: { preset: 'record-out' },
    },
  },
  {
    id: 'gatefold',
    title: 'Gatefold, two records',
    about: 'A wide picture across the open sleeve, with two transparent red records.',
    config: {
      seed: 3,
      packaging: { type: 'gatefold', finish: 'matte' },
      records: [
        { colors: [{ color: '#e0000a', opacity: 0.32 }], weight: 'heavy' },
        { colors: [{ color: '#e0000a', opacity: 0.32 }], weight: 'heavy' },
      ],
      artwork: release('freight', {
        insideLeft: { src: 'freight/inside-left.svg' },
        insideRight: { src: 'freight/inside-right.svg' },
      }),
      background: { color: '#d9dad8' },
      camera: { preset: 'open-gatefold' },
      pose: { record: 0.35 },
      animation: createAnimation('open-close', {
        packaging: { type: 'gatefold' },
        camera: { preset: 'open-gatefold' },
      }),
    },
  },
  {
    id: 'foil',
    title: 'Foil and clear vinyl',
    about: 'Lines stamped in gold on a soft-touch sleeve, and a record you can see through.',
    config: {
      seed: 21,
      packaging: {
        finish: 'matte',
        foil: 'glasshouse/foil.svg',
        foilColor: '#d8b468',
        emboss: 'glasshouse/foil.svg',
        embossDepth: -0.12,
      },
      artwork: release('glasshouse'),
      records: [{ colors: [{ color: '#e6f4ea', opacity: 0.06 }] }],
      background: { color: '#24403c' },
      camera: { preset: 'partly-out' },
    },
  },
  {
    id: 'linen',
    title: 'Linen texture',
    about: 'Fine lines on embossed linen board, with a swirled record.',
    config: {
      seed: 6,
      packaging: { finish: 'linen' },
      artwork: release('magnetic'),
      records: [{ pattern: 'swirl', colors: [{ color: '#10294d' }, { color: '#f3ead8' }], amount: 0.5 }],
      background: { color: '#c5c9cf' },
      camera: { preset: 'record-out' },
    },
  },
  {
    id: 'single',
    title: 'Seven-inch single',
    about: 'A small sleeve and an orange record with a large hole.',
    config: {
      seed: 5,
      size: 7,
      packaging: { finish: 'satin' },
      inner: { type: 'none' },
      artwork: release('sunday'),
      records: [{ colors: [{ color: '#f0801f', opacity: 0.8 }], largeHole: true, tracks: 1 }],
      background: { color: '#2b636b' },
      camera: { preset: 'record-out' },
    },
  },
  {
    id: 'box',
    title: 'Box of three',
    about: 'A rigid box with its lid off and three heavy records inside.',
    config: {
      seed: 9,
      packaging: { type: 'box', finish: 'textured' },
      records: [{ weight: 'heavy' }, { weight: 'heavy' }, { weight: 'heavy' }],
      artwork: release('rooms'),
      lighting: { preset: 'gallery' },
      background: { color: '#c9c4b8' },
      camera: { preset: 'three-quarter' },
      pose: { open: 1 },
    },
  },
  {
    id: 'picture-disc',
    title: 'Picture disc',
    about: 'The artwork pressed into the record itself, without a sleeve.',
    config: {
      seed: 14,
      packaging: { type: 'none' },
      inner: { type: 'none' },
      records: [{ pattern: 'picture' }],
      artwork: {
        discA: { src: 'signal/disc.svg' },
        discB: { src: 'signal/disc.svg', rotation: 90 },
      },
      background: { color: '#cbbfa9' },
      camera: { preset: 'floating' },
      animation: createAnimation('record-spin', { camera: { preset: 'floating' } }),
    },
  },
];

/** Folder with the artwork of this package, seen from the published file. */
const FOLDER = '../artwork/';

/**
 * The scene of a preset, ready for the element. Without `artwork` the images are found beside this package, which works
 * from a content network and with bundlers that keep `import.meta.url`. Give an address if you host the folder yourself.
 */
export function presetConfig(id: string, artwork?: string): GrooveframeInput {
  const preset = PRESETS.find((each) => each.id === id);
  if (!preset)
    throw new Error(`There is no preset "${id}". There are: ${PRESETS.map((p) => p.id).join(', ')}.`);
  const base = artwork
    ? new URL(
        artwork.endsWith('/') ? artwork : `${artwork}/`,
        globalThis.document?.baseURI ?? import.meta.url,
      )
    : new URL(FOLDER, import.meta.url);
  const visit = (value: unknown, key: string): unknown => {
    if (typeof value === 'string')
      return ['src', 'foil', 'emboss', 'spotGloss'].includes(key) && value
        ? new URL(value, base).href
        : value;
    if (Array.isArray(value)) return value.map((each) => visit(each, ''));
    if (typeof value === 'object' && value !== null)
      return Object.fromEntries(Object.entries(value).map(([name, inner]) => [name, visit(inner, name)]));
    return value;
  };
  return visit(preset.config, '') as GrooveframeInput;
}
