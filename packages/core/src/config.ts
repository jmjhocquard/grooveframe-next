import {
  choice,
  color,
  flag,
  type Infer,
  type Issue,
  list,
  number,
  object,
  optional,
  type Partially,
  text,
  whole,
} from './schema.js';

export const CONFIG_VERSION = 1;

export const PACKAGING_TYPES = ['sleeve', 'gatefold', 'box', 'none'] as const;
export const VINYL_PATTERNS = [
  'solid',
  'marble',
  'splatter',
  'swirl',
  'segments',
  'core',
  'picture',
] as const;
export const FINISHES = ['uncoated', 'matte', 'satin', 'gloss', 'textured', 'linen'] as const;
export const STICKER_SHAPES = ['circle', 'rectangle', 'die-cut'] as const;
export const STICKER_MATERIALS = ['paper', 'gloss', 'clear', 'foil', 'holographic'] as const;
export const CAMERAS = [
  'front',
  'three-quarter',
  'rear',
  'spine',
  'groove-macro',
  'open-gatefold',
  'partly-out',
  'record-out',
  'floating',
  'exploded',
] as const;
export const LIGHTINGS = ['studio', 'window', 'overhead', 'rim', 'gallery', 'custom'] as const;

/** Every face that can carry artwork. Names stay the same across packaging types, so changing type loses nothing. */
export const ARTWORK_SLOTS = [
  'front',
  'back',
  'spine',
  'insideLeft',
  'insideRight',
  'innerFront',
  'innerBack',
  'labelA',
  'labelB',
  'discA',
  'discB',
] as const;
export type ArtworkSlot = (typeof ARTWORK_SLOTS)[number];
/** The faces that every record has for itself: its inner sleeve, its labels and the disc. */
export const RECORD_SLOTS = ['innerFront', 'innerBack', 'labelA', 'labelB', 'discA', 'discB'] as const;
export type RecordSlot = (typeof RECORD_SLOTS)[number];

const artwork = object({
  src: text('', 'Address of an image: https, a path on the same site, data: or blob:', 40_000_000),
  fit: choice(['cover', 'contain', 'fill'], 'cover', 'How the image fills its surface, as object-fit in CSS'),
  zoom: number(1, 0.1, 20, 'Scale on top of the fit'),
  x: number(0, -2, 2, 'Shift to the right, as a share of the surface width'),
  y: number(0, -2, 2, 'Shift upwards, as a share of the surface height'),
  rotation: number(0, -360, 360, 'Turn in degrees, counter-clockwise'),
  background: color('#ffffff', 'Colour where the image does not reach'),
});

const images = <S extends ArtworkSlot>(slots: readonly S[], about: string) =>
  object(
    Object.fromEntries(slots.map((slot) => [slot, optional(artwork)])) as Record<
      S,
      ReturnType<typeof optional<Infer<typeof artwork>>>
    >,
    about,
  );

const vinylColor = object({
  color: color('#0a0a0b', 'Colour of the compound'),
  opacity: number(1, 0, 1, 'Amount of pigment. 0 is colourless and clear, 0.35 a tinted window, 1 solid'),
});

const record = object(
  {
    pattern: choice(VINYL_PATTERNS, 'solid', 'How the colours are pressed together'),
    colors: list(vinylColor, [{}], 4, 'One to four colours. The first is the base'),
    scale: number(1, 0.3, 3, 'Size of the pattern'),
    amount: number(0.5, 0, 1, 'How much of the other colours the pattern shows'),
    weight: choice(['standard', 'heavy'], 'standard', 'Heavy stands for 180 g'),
    largeHole: flag(false, '7 inch only: 38 mm hole'),
    tracks: whole(0, 0, 20, 'Tracks on a side. 0 lets the seed decide'),
    labelColor: color('#e8dcc0', 'Label paper where no artwork is given'),
    artwork: images(
      RECORD_SLOTS,
      'Images of this record alone. A surface left out shows the shared artwork; one with an empty src stays blank',
    ),
  },
  'A record',
);

const sticker = object(
  {
    name: text('Sticker', 'Shown in the studio', 80),
    src: text('', 'Image. Its transparency gives the outline of a die-cut sticker', 40_000_000),
    shape: choice(STICKER_SHAPES, 'circle', 'Outline'),
    material: choice(STICKER_MATERIALS, 'paper', 'Stock'),
    surface: choice(['front', 'back'], 'front', 'Side of the package'),
    on: choice(['film', 'board'], 'film', 'Stuck on the shrink-wrap, or on the printed board'),
    x: number(100, -400, 400, 'Centre, in millimetres to the right of the middle'),
    y: number(100, -400, 400, 'Centre, in millimetres above the middle'),
    width: number(51, 5, 320, 'Millimetres'),
    height: number(51, 5, 320, 'Millimetres. Ignored by circles'),
    radius: number(2, 0, 160, 'Corner radius of rectangles, in millimetres'),
    rotation: number(0, -360, 360, 'Degrees, counter-clockwise'),
    color: color('#f2c230', 'Colour of the stock'),
    text: text('', 'Text printed when no image is given. A line break starts a new line', 200),
    textColor: color('#16161a', 'Colour of that text'),
    border: number(1.5, 0, 20, 'Die-cut only: blank border around the image, in millimetres'),
    thickness: number(0.1, 0.03, 1, 'Millimetres'),
    lift: number(0.1, 0, 1, 'How far the edge has come loose'),
  },
  'A sticker',
);

const vector = (x: number, y: number, z: number, about: string) =>
  object(
    {
      x: number(x, -5000, 5000, 'Right'),
      y: number(y, -5000, 5000, 'Up'),
      z: number(z, -5000, 5000, 'Towards the viewer'),
    },
    about,
  );

const softbox = object({
  position: vector(0, 1200, 900, 'Centre, in millimetres from the product'),
  width: number(600, 10, 4000, 'Millimetres'),
  height: number(600, 10, 4000, 'Millimetres'),
  roll: number(0, -180, 180, 'Turn about its own axis, in degrees'),
  intensity: number(1, 0, 50, 'Relative brightness'),
  color: color('#ffffff', 'Colour of the light'),
  falloff: number(0.5, 0, 1, 'How much darker the rim is than the middle'),
  feather: number(0.1, 0.01, 1, 'How softly the edge fades'),
});

const clip = object({
  target: choice(
    ['spin', 'yaw', 'pitch', 'record', 'inner', 'open', 'explode', 'zoom', 'panX', 'panY'],
    'yaw',
    'What moves',
  ),
  start: number(0, 0, 600, 'Seconds from the beginning'),
  duration: number(2, 0.01, 600, 'Seconds'),
  from: number(0, -36000, 36000, 'Value at the start'),
  to: number(0, -36000, 36000, 'Value at the end'),
  ease: choice(['linear', 'smooth', 'in', 'out', 'spring'], 'smooth', 'Shape of the movement'),
});

const configSchema = object(
  {
    version: choice([CONFIG_VERSION], CONFIG_VERSION, 'Version of this format'),
    seed: whole(1, 0, 4294967295, 'Everything random follows from this number'),
    size: choice([7, 10, 12], 12, 'Record size in inches'),
    packaging: object(
      {
        type: choice(PACKAGING_TYPES, 'sleeve', 'Kind of package. none shows the record alone'),
        spine: number(0, 0, 60, 'Depth in millimetres. 0 follows from the contents'),
        boardThickness: number(0.45, 0.2, 3, 'Millimetres'),
        boardColor: color('#e9e6df', 'Colour of the raw board: its edges and the inside of the pocket'),
        printColor: color('#1b1c20', 'Colour of printed surfaces without artwork'),
        finish: choice(FINISHES, 'satin', 'Surface of the printed board'),
        spotGloss: text('', 'Image whose light areas carry spot varnish on the front', 40_000_000),
        foil: text('', 'Image whose light areas are stamped with foil on the front', 40_000_000),
        foilColor: color('#d9b45b', 'Colour of the foil'),
        emboss: text('', 'Image whose light areas are raised on the front', 40_000_000),
        embossDepth: number(0.3, -1, 1, 'Millimetres. Negative presses the areas in'),
        wear: number(0.15, 0, 1, 'Small signs of handling on edges and corners'),
      },
      'The outer package',
    ),
    inner: object(
      {
        type: choice(
          ['none', 'plain', 'die-cut'],
          'die-cut',
          'Inner sleeve. die-cut shows the label through a hole',
        ),
        color: color('#f1eee7', 'Paper colour where no artwork is given'),
      },
      'The inner sleeves',
    ),
    records: list(record, [{}], 4, 'The records, first one in front'),
    artwork: images(
      ARTWORK_SLOTS,
      'Images by surface. Those of labels, discs and inner sleeves serve every record',
    ),
    film: object(
      {
        enabled: flag(false, 'Shrink-wrap around the closed package'),
        tension: number(0.6, 0, 1, '0 is loosely gathered, 1 is drawn tight'),
        gloss: number(0.9, 0, 1, '1 is clear and shiny, 0 is dull'),
        opened: number(0, 0, 1, 'How far the film has been cut open along the mouth'),
      },
      'Shrink-wrap',
    ),
    stickers: list(sticker, [], 12, 'Stickers, in the order they were stuck on'),
    lighting: object({
      preset: choice(LIGHTINGS, 'studio', 'A set of lights. custom uses the list below'),
      softboxes: list(softbox, [], 8, 'Your own lights, for preset custom'),
      room: number(1, 0, 5, 'Brightness of the room around the lights'),
      exposure: number(0, -4, 4, 'Stops'),
      rotation: number(
        0,
        -180,
        180,
        'Turns all lights around the product, in degrees. Behind it they leave its front dark',
      ),
      reflections: number(1, 0, 2, 'Strength of the lights in reflections'),
    }),
    background: object({
      transparent: flag(false, 'No background: the page shows through'),
      color: color('#c9c9c6', 'Backdrop'),
      ground: choice(['none', 'floor', 'wall'], 'floor', 'A surface that receives the shadow'),
      shadow: number(0.8, 0, 1, 'Strength of that shadow'),
    }),
    camera: object({
      preset: choice(CAMERAS, 'three-quarter', 'A point of view, with the pose that suits it'),
      fov: number(20, 5, 70, 'Vertical angle of view, in degrees'),
    }),
    pose: object(
      {
        yaw: optional(
          number(0, -36000, 36000, 'Degrees. Positive turns the front to the right and shows the spine'),
        ),
        pitch: optional(number(0, -90, 90, 'Degrees. Positive tips the top towards the viewer')),
        spin: optional(
          number(
            0,
            -36000,
            36000,
            'Turn of the record, in degrees, counter-clockwise. A record that plays turns the other way',
          ),
        ),
        record: optional(number(0, 0, 1, 'How far the record is out')),
        inner: optional(number(0, 0, 1, 'How far the inner sleeve is out')),
        only: optional(
          whole(0, 0, 3, 'The one record that comes out, counted from 0. Left out, all of them do'),
        ),
        open: optional(number(0, 0, 1, 'How far a gatefold or a box is open')),
        explode: optional(number(0, 0, 1, 'How far the layers are apart')),
        zoom: optional(number(1, 0.1, 40, 'Magnification')),
        panX: optional(number(0, -1000, 1000, 'Shift of the product to the right, in millimetres')),
        panY: optional(number(0, -1000, 1000, 'Shift of the product upwards, in millimetres')),
      },
      'Overrides of the camera preset. Values left out follow the preset',
    ),
    animation: object({
      duration: number(0, 0, 600, 'Seconds. 0 means no animation'),
      loop: flag(true, 'Start again at the end'),
      clips: list(clip, [], 64, 'Movements. A later one wins where two overlap'),
    }),
  },
  'A Grooveframe scene',
);

export type GrooveframeConfig = Infer<typeof configSchema>;
/** What people write: any part may be left out. */
export type GrooveframeInput = Partially<GrooveframeConfig>;
export type Artwork = Infer<typeof artwork>;
export type RecordConfig = Infer<typeof record>;
export type StickerConfig = Infer<typeof sticker>;
export type SoftboxConfig = Infer<typeof softbox>;
export type ClipConfig = Infer<typeof clip>;

/** What a surface shows. A record's own artwork goes before the artwork that all records share. */
export function artworkOf(config: GrooveframeConfig, slot: ArtworkSlot, record?: number): Artwork | null {
  const own = record === undefined ? undefined : config.records[record]?.artwork[slot as RecordSlot];
  return own ?? config.artwork[slot];
}

/** Settings that a configuration asks for but that cannot do anything, in words. Harmless leftovers are not listed. */
export function idleSettings(config: GrooveframeConfig): string[] {
  const { size, packaging, film, lighting, records } = config;
  const notes: string[] = [];
  if (lighting.preset === 'custom' && !lighting.softboxes.length)
    notes.push('lighting.preset is "custom", but there are no softboxes: the studio lights are shown.');
  if (packaging.type === 'none' && film.enabled)
    notes.push('film.enabled does nothing without packaging: film is wrapped around a closed package.');
  records.forEach((record, i) => {
    if (record.largeHole && size !== 7)
      notes.push(`records[${i}].largeHole does nothing: only a seven-inch record has a large hole.`);
    const picture = (['discA', 'discB'] as const).some((slot) => artworkOf(config, slot, i)?.src);
    if (record.pattern === 'picture' && !picture)
      notes.push(`records[${i}].pattern is "picture", but there is no artwork for discA or discB.`);
  });
  return notes;
}

export interface ParsedConfig {
  readonly config: GrooveframeConfig;
  readonly issues: readonly Issue[];
}

/** Completes a configuration with defaults. Problems are reported and repaired, never thrown. */
export function parseConfig(input: unknown = {}): ParsedConfig {
  const issues: Issue[] = [];
  let source = input;
  if (typeof input === 'string') {
    try {
      source = JSON.parse(input);
    } catch (error) {
      issues.push({ path: '', message: `not valid JSON: ${(error as Error).message}` });
      source = {};
    }
  }
  const version = (source as { version?: unknown } | null)?.version;
  if (typeof version === 'number' && version > CONFIG_VERSION) {
    issues.push({
      path: 'version',
      message: `written for version ${version}; this release reads version ${CONFIG_VERSION}`,
    });
    source = { ...(source as object), version: CONFIG_VERSION };
  }
  if (typeof source === 'object' && source !== null && '$schema' in source) {
    // Editors find the description of the format by this key. It says nothing about the scene.
    const { $schema: _, ...rest } = source;
    source = rest;
  }
  const config = configSchema.parse(source, '', issues);
  return {
    config: config.records.length ? config : { ...config, records: configSchema.parse({}, '', []).records },
    issues,
  };
}

/** The short form of a configuration: only what differs from the defaults, for embed codes and files. */
export function compactConfig(config: GrooveframeInput): GrooveframeInput {
  const short = configSchema.short(config) as object | undefined;
  return { version: CONFIG_VERSION, ...short };
}

/** JSON Schema of the format, for editors and other languages. */
export const configJsonSchema = (): Record<string, unknown> => ({
  $schema: 'https://json-schema.org/draft/2020-12/schema',
  title: 'Grooveframe configuration',
  ...describe(),
});

function describe(): Record<string, unknown> {
  const { properties, ...rest } = configSchema.json() as { properties: object };
  return {
    ...rest,
    properties: {
      $schema: { type: 'string', description: 'Address of this description, for editors' },
      ...properties,
    },
  };
}
