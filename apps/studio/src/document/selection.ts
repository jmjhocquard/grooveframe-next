/** What the settings belong to: a part of the package laid flat, or an area of the scene. */
import {
  type Artwork,
  type ArtworkSlot,
  artworkOf,
  type GrooveframeConfig,
  type Pose,
  parseConfig,
  RECORD_SLOTS,
  type RecordSlot,
} from '@grooveframe/core';
import { withValue } from './paths.js';

/** A printed face: `labelA` belongs to the package or to the first record, `labelA:1` to the second record. */
export type FaceId = ArtworkSlot | `${RecordSlot}:${number}`;

export type Selection =
  | 'sleeve'
  | 'inner'
  | 'film'
  | 'stickers'
  | 'light'
  | 'view'
  | 'motion'
  | 'export'
  | `face:${FaceId}`
  | `record:${number}`
  | `sticker:${number}`;

export const FACE_NAMES: Readonly<Record<ArtworkSlot, string>> = {
  front: 'Front',
  back: 'Back',
  spine: 'Spine',
  insideLeft: 'Inside left',
  insideRight: 'Inside right',
  innerFront: 'Inner sleeve, front',
  innerBack: 'Inner sleeve, back',
  labelA: 'Label A',
  labelB: 'Label B',
  discA: 'Disc, side A',
  discB: 'Disc, side B',
};

const isRecordSlot = (slot: ArtworkSlot): slot is RecordSlot =>
  (RECORD_SLOTS as readonly string[]).includes(slot);

export const faceId = (slot: ArtworkSlot, record = 0): FaceId =>
  record > 0 && isRecordSlot(slot) ? `${slot}:${record}` : slot;

/** The surface of a face, and the record it belongs to if it is one of a record's own. */
export function faceOf(id: FaceId): { slot: ArtworkSlot; record: number | undefined } {
  const [slot, record] = id.split(':') as [ArtworkSlot, string | undefined];
  return { slot, record: isRecordSlot(slot) ? Number(record ?? 0) : undefined };
}

export const artOf = (config: GrooveframeConfig, id: FaceId): Artwork | null => {
  const { slot, record } = faceOf(id);
  return artworkOf(config, slot, record);
};

/** Whether a face has artwork of its own instead of the one that all records share. */
export const isOwn = (config: GrooveframeConfig, id: FaceId): boolean => {
  const { slot, record } = faceOf(id);
  return record !== undefined && Boolean(config.records[record]?.artwork[slot as RecordSlot]);
};

/** Where the artwork that a face shows stands in the configuration. */
export const artPath = (config: GrooveframeConfig, id: FaceId): string => {
  const { slot, record } = faceOf(id);
  return isOwn(config, id) ? `records.${record}.artwork.${slot}` : `artwork.${slot}`;
};

export const withArt = (config: GrooveframeConfig, id: FaceId, art: Artwork | null): GrooveframeConfig =>
  withValue(config, artPath(config, id), art);

/** Artwork without an image: the surface stays blank, whatever the other records show. */
export const BLANK = parseConfig({ artwork: { front: {} } }).config.artwork.front as Artwork;

/** Like `withArt`, for the face of that name and no other: in an album, a face that followed the shared artwork gets its own. */
export function withArtFor(config: GrooveframeConfig, id: FaceId, art: Artwork | null): GrooveframeConfig {
  const { slot, record } = faceOf(id);
  if (record === undefined || (config.records.length < 2 && !isOwn(config, id)))
    return withArt(config, id, art);
  return withValue(config, `records.${record}.artwork.${slot}`, art ?? BLANK);
}

/**
 * The records in another order, or fewer or more of them. `order` names their former places. The one that comes out alone is
 * followed to its new place.
 */
export function withRecords(config: GrooveframeConfig, order: readonly number[]): GrooveframeConfig {
  const records = order.flatMap((from) => config.records[from] ?? []);
  const { only } = config.pose;
  const now = only === null ? -1 : order.indexOf(only);
  return { ...config, records, pose: { ...config.pose, only: now < 0 ? null : now } };
}

/** The sides of an album run on from record to record: A and B, then C and D. */
export function faceName(id: FaceId, records: number): string {
  const { slot, record } = faceOf(id);
  if (record === undefined || records < 2) return FACE_NAMES[slot];
  if (slot === 'innerFront' || slot === 'innerBack')
    return `Inner sleeve ${record + 1}, ${slot === 'innerFront' ? 'front' : 'back'}`;
  const side = String.fromCharCode(65 + 2 * record + (slot.endsWith('B') ? 1 : 0));
  return slot.startsWith('label') ? `Label ${side}` : `Disc, side ${side}`;
}

/** The faces that the present kind of package shows, in the order of the map. */
export function facesOf({ packaging, inner, records }: GrooveframeConfig): FaceId[] {
  const faces: FaceId[] = [];
  if (packaging.type !== 'none') faces.push('back', 'spine', 'front');
  if (packaging.type === 'gatefold') faces.push('insideLeft', 'insideRight');
  for (const [i, { pattern }] of records.entries()) {
    const slots: RecordSlot[] = [
      ...(inner.type !== 'none' ? (['innerFront', 'innerBack'] as const) : []),
      'labelA',
      'labelB',
      ...(pattern === 'picture' ? (['discA', 'discB'] as const) : []),
    ];
    faces.push(...slots.map((slot) => faceId(slot, i)));
  }
  return faces;
}

export const nameOf = (selection: Selection, { records, stickers }: GrooveframeConfig): string => {
  const [kind, which] = selection.split(':');
  if (kind === 'face') return faceName(selection.slice(5) as FaceId, records.length);
  if (kind === 'record') return records.length > 1 ? `Record ${Number(which) + 1}` : 'Record';
  if (kind === 'sticker') return stickers[Number(which)]?.name || `Sticker ${Number(which) + 1}`;
  if (kind === 'inner') return 'Inner sleeve';
  if (kind === 'sleeve') return 'Package';
  if (kind === 'film') return 'Shrink-wrap';
  return `${selection.charAt(0).toUpperCase()}${selection.slice(1)}`;
};

/** A selection that still exists after the document has changed. */
export function valid(selection: Selection, config: GrooveframeConfig): Selection {
  const [kind, which] = selection.split(':');
  if (kind === 'record' && Number(which) >= config.records.length) return 'record:0';
  if (kind === 'sticker' && Number(which) >= config.stickers.length) return 'stickers';
  if (kind === 'face' && !facesOf(config).includes(selection.slice(5) as FaceId))
    // Artwork that this package does not show is kept, and can still be reached.
    return selection.split(':').length === 2 && config.artwork[which as ArtworkSlot] ? selection : 'record:0';
  return selection;
}

export type Look = Pick<GrooveframeConfig, 'camera'> & { readonly pose: Partial<Pose> };

/**
 * A view that shows a part well while it is being edited, or nothing where the scene's own view is what counts. It never changes
 * the document.
 */
export function lookAt(selection: Selection, config: GrooveframeConfig, opened = false): Look | undefined {
  const { fov } = config.camera;
  const look = (preset: GrooveframeConfig['camera']['preset'], pose: Partial<Pose> = {}): Look => ({
    camera: { preset, fov },
    pose,
  });
  const packed = config.packaging.type !== 'none';
  const [kind, which, nth] = selection.split(':');
  // One record of several comes out alone, or those in front of it would hide it.
  const alone = (record: number) => (config.records.length > 1 ? { only: record } : {});
  const taken = (record: number) => (config.records.length > 1 ? { only: record, record: 1 } : {});
  // The settings of the package show the scene, unless someone asks to see inside.
  if (kind === 'sleeve' && opened && config.packaging.type === 'gatefold') return look('open-gatefold');
  if (kind === 'sleeve' && opened && config.packaging.type === 'box')
    return look('three-quarter', { open: 1 });
  if (kind === 'record') return look(packed ? 'record-out' : 'front', taken(Number(which)));
  if (kind === 'inner') return look('partly-out', { inner: 0.6, record: 0 });
  if (kind === 'sticker' && config.stickers[Number(which)]?.surface === 'back') return look('rear');
  if (kind === 'sticker' || kind === 'stickers') return look('front');
  if (kind !== 'face') return undefined;
  switch (which as ArtworkSlot) {
    case 'front':
      return look('front');
    case 'back':
      return look('rear');
    case 'spine':
      return look('spine');
    case 'insideLeft':
    case 'insideRight':
      return look('open-gatefold');
    case 'innerFront':
      return look('partly-out', { yaw: 0, inner: 0.8, record: 0, ...alone(Number(nth ?? 0)) });
    case 'innerBack':
      return look('partly-out', { yaw: 180, inner: 0.8, record: 0, ...alone(Number(nth ?? 0)) });
    case 'labelB':
    case 'discB':
      return look(packed ? 'record-out' : 'front', { yaw: 180, ...taken(Number(nth ?? 0)) });
    default:
      return look(packed ? 'record-out' : 'front', { yaw: 0, ...taken(Number(nth ?? 0)) });
  }
}
