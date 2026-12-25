/**
 * Pictures that show in the guide what a word stands for. `tools/preset-pictures.ts` draws them, the guide shows a group
 * where its text says "::gallery <group>".
 */
import type { GrooveframeInput } from '@grooveframe/core';

export interface Example {
  readonly name: string;
  /** What the picture shows, for those who do not see it. */
  readonly about: string;
  /** The scene it starts from, and what differs. */
  readonly preset: string;
  readonly config: GrooveframeInput;
}

const disc = {
  packaging: { type: 'none' },
  inner: { type: 'none' },
  camera: { preset: 'front' },
  background: { color: '#c9c9c6', ground: 'none' },
} as const;
const pressed = (
  pattern: 'solid' | 'marble' | 'splatter' | 'swirl' | 'segments' | 'core',
  about: string,
  colors: readonly string[],
): Example => ({
  name: pattern,
  about,
  preset: 'splatter',
  config: { ...disc, records: [{ pattern, colors: colors.map((color) => ({ color })) }] },
});
const finish = (
  name: 'uncoated' | 'matte' | 'satin' | 'gloss' | 'textured' | 'linen',
  about: string,
): Example => ({
  name,
  about,
  preset: 'splatter',
  // Turned until the cover mirrors a lamp, and close enough for its relief.
  config: { packaging: { finish: name }, camera: { preset: 'three-quarter' }, pose: { zoom: 2.4, panY: 60 } },
});
const light = (name: 'studio' | 'window' | 'overhead' | 'rim' | 'gallery', about: string): Example => ({
  name,
  about,
  preset: 'sealed',
  config: { lighting: { preset: name }, stickers: [] },
});
const view = (
  name: NonNullable<NonNullable<GrooveframeInput['camera']>['preset']>,
  about: string,
): Example => ({
  name,
  about,
  preset: name === 'open-gatefold' ? 'gatefold' : 'splatter',
  config: { camera: { preset: name } },
});

export const GALLERY = {
  patterns: [
    pressed('solid', 'A plain black record', ['#0a0a0b']),
    pressed('marble', 'Veils of dark green, pale green and cream', ['#27494d', '#9db7ad', '#ece4d3']),
    pressed('splatter', 'Drops of red, blue and yellow on cream', [
      '#efe3c8',
      '#c93a22',
      '#182541',
      '#e5a32c',
    ]),
    pressed('swirl', 'One broad spiral of blue and cream', ['#10294d', '#f3ead8']),
    pressed('segments', 'Sectors of red and cream', ['#b8322a', '#efe3c8']),
    pressed('core', 'Yellow around the label, blue outside', ['#e5a32c', '#182541']),
    {
      name: 'picture',
      about: 'Artwork across the whole record',
      preset: 'picture-disc',
      config: { camera: { preset: 'front' }, background: { color: '#c9c9c6', ground: 'none' } },
    },
  ],
  finishes: [
    finish('uncoated', 'Dull board that swallows the light'),
    finish('matte', 'A soft, even sheen'),
    finish('satin', 'A wide, blurred reflection'),
    finish('gloss', 'A sharp reflection of a lamp'),
    finish('textured', 'Board with a fine grain'),
    finish('linen', 'Board with the weave of cloth'),
  ],
  lights: [
    light('studio', 'Two narrow lamps left and right of a sealed sleeve'),
    light('window', 'Soft daylight from the left'),
    light('overhead', 'One large lamp above'),
    light('rim', 'Dark, with light along the edges'),
    light('gallery', 'A row of spots from above'),
  ],
  views: [
    view('front', 'Straight from the front'),
    view('three-quarter', 'Turned to the side'),
    view('rear', 'The back cover'),
    view('spine', 'Close to the spine'),
    view('groove-macro', 'Very close to the grooves'),
    view('open-gatefold', 'A gatefold opened out'),
    view('partly-out', 'The record looks out of its sleeve'),
    view('record-out', 'The record beside its sleeve'),
    view('floating', 'Seen from below, the record half out'),
    view('exploded', 'All layers apart'),
  ],
} as const satisfies Record<string, readonly Example[]>;

/** Scenes that fill the width of a large window on the start page, and so have a wide picture as well as a square one. */
export const WIDE = ['grooves', 'gatefold'];
