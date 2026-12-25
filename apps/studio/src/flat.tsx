/** Surfaces drawn flat: small in the map, large when cropping. The placing is the one the engine uses. */
import {
  type Artwork,
  type ArtworkSlot,
  buildPackage,
  type GrooveframeConfig,
  recordDimensions,
} from '@grooveframe/core/internal';
import type { CSSProperties } from 'react';
import type { HeldImage } from './document/images.js';
import { assetHash } from './document/project.js';
import { artOf, type FaceId, faceOf } from './document/selection.js';
import { heldImages, useStudio } from './store.js';

interface Area {
  readonly width: number;
  readonly height: number;
  readonly round: boolean;
}
let known = '';
let built: ReturnType<typeof buildPackage>['parts'] | undefined;
const areas = new Map<ArtworkSlot, Area>();

/** Width and height of a surface in millimetres. Round ones have a radius for a corner. */
export function areaOf(config: GrooveframeConfig, slot: ArtworkSlot): Area {
  // The geometry is built to measure it, which takes too long to be done for every face at every step of a slider.
  const { size, packaging, inner, film, seed, records } = config;
  const bodies = records.map(({ colors, labelColor, artwork, ...body }) => body);
  const key = JSON.stringify([size, packaging, inner, film, seed, bodies]);
  if (key !== known) {
    areas.clear();
    built = undefined;
  }
  known = key;
  let area = areas.get(slot);
  if (!area) {
    area = measured(config, slot);
    areas.set(slot, area);
  }
  return area;
}

function measured(config: GrooveframeConfig, slot: ArtworkSlot): Area {
  const record = recordDimensions({ size: config.size });
  if (slot === 'labelA' || slot === 'labelB')
    return { width: record.label * 2, height: record.label * 2, round: true };
  if (slot === 'discA' || slot === 'discB')
    return { width: record.radius * 2, height: record.radius * 2, round: true };
  built ??= buildPackage(config).parts;
  const parts = built;
  for (const part of parts)
    for (const { surface } of part.surfaces)
      if ((surface.kind === 'print' || surface.kind === 'paper') && surface.slot === slot && !surface.seam)
        return { width: surface.picture?.width ?? surface.area[0], height: surface.area[1], round: false };
  // The spine of a pocket is half on the front mesh and half on the back one.
  for (const part of parts)
    for (const { surface } of part.surfaces)
      if (slot === 'spine' && surface.kind === 'print' && surface.spine)
        return { width: surface.spine.depth, height: surface.area[1], round: false };
  return { width: config.size * 26.25, height: config.size * 26, round: false };
}

const heldAt = (address: string | undefined): HeldImage | undefined => {
  if (!address) return undefined;
  const hash = assetHash(address);
  return hash ? heldImages().get(hash) : heldImages().at(address);
};
/** The image behind an address of the document. One that lies elsewhere follows when its size is known. */
export const useHeld = (address: string | undefined): HeldImage | undefined =>
  useStudio(() => heldAt(address));

/** Where the image lies, as shares of the surface: its size before turning, and its middle. */
export function placing(
  area: { width: number; height: number },
  image: { width: number; height: number },
  art: Artwork,
): { width: number; height: number } {
  const angle = (art.rotation * Math.PI) / 180;
  const [c, s] = [Math.abs(Math.cos(angle)), Math.abs(Math.sin(angle))];
  const room = [c * area.width + s * area.height, s * area.width + c * area.height] as const;
  const ratios = [room[0] / image.width, room[1] / image.height];
  const scale = art.fit === 'cover' ? Math.max(...ratios) : art.fit === 'contain' ? Math.min(...ratios) : 0;
  return {
    width: (scale ? image.width * scale : room[0]) * art.zoom,
    height: (scale ? image.height * scale : room[1]) * art.zoom,
  };
}

export function imageStyle(
  area: { width: number; height: number },
  image: HeldImage,
  art: Artwork,
): CSSProperties {
  const { width, height } = placing(area, image, art);
  return {
    position: 'absolute',
    width: `${(width / area.width) * 100}%`,
    height: `${(height / area.height) * 100}%`,
    left: `${(0.5 + art.x) * 100}%`,
    top: `${(0.5 - art.y) * 100}%`,
    maxWidth: 'none',
    transform: `translate(-50%, -50%) rotate(${-art.rotation}deg)`,
  };
}

const isDark = (hex: string) => {
  const long = hex.length === 4 ? [...hex.slice(1)].map((c) => c + c).join('') : hex.slice(1);
  const [r, g, b] = [0, 2, 4].map((at) => Number.parseInt(long.slice(at, at + 2), 16)) as [
    number,
    number,
    number,
  ];
  return 0.299 * r + 0.587 * g + 0.114 * b < 128;
};

/** One surface with its artwork, filling its parent's width. */
export function Flat({
  config,
  face,
  blank,
  stretch,
  inviting,
}: {
  config: GrooveframeConfig;
  face: FaceId;
  blank: string;
  stretch?: boolean;
  /** Without an image it shows that one can be put there. */
  inviting?: boolean;
}) {
  const area = areaOf(config, faceOf(face).slot);
  const art = artOf(config, face);
  const image = useHeld(art?.src);
  const empty = inviting && !art?.src;
  return (
    <span
      className={`flat${area.round ? ' round' : ''}${stretch ? ' strip' : ''}${empty ? ' empty' : ''}`}
      style={{
        ...(!stretch && { aspectRatio: `${area.width} / ${area.height}` }),
        background: image && art ? art.background : blank,
        ...(empty && { color: isDark(blank) ? '#f2f2f1' : '#1d1e1f' }),
      }}
    >
      {empty && !stretch && (
        <svg viewBox="0 0 12 12" aria-hidden="true">
          <path d="M6 1.5v9M1.5 6h9" />
        </svg>
      )}
      {image && art && (
        <img src={image.address} alt="" draggable={false} style={imageStyle(area, image, art)} />
      )}
    </span>
  );
}
