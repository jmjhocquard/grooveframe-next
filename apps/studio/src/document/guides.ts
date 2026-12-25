/** What a printer asks of artwork: image past the cut, and nothing important close to it. */
import type { ArtworkSlot, GrooveframeConfig } from '@grooveframe/core';

/** Millimetres. Presses ask for 3 of bleed on sleeves and labels alike. */
export const BLEED = 3;
export const SAFE = 5;

interface Size {
  readonly width: number;
  readonly height: number;
}
type Place = Pick<NonNullable<GrooveframeConfig['artwork'][ArtworkSlot]>, 'x' | 'y' | 'rotation'>;

/**
 * Whether an image covers a surface and `extra` millimetres around it. `shares` is the size of the image before turning, in
 * millimetres; x and y are shares of the surface, y upwards, and the image turns counter-clockwise.
 */
export function covers(area: Size & { round: boolean }, shares: Size, art: Place, extra: number): boolean {
  const angle = (art.rotation * Math.PI) / 180;
  const [c, s] = [Math.cos(angle), Math.sin(angle)];
  // A little less than nothing: an image that fits exactly has lost its last digits.
  const spare = (x: number, y: number) => {
    const [dx, dy] = [x - art.x * area.width, y - art.y * area.height];
    return Math.min(
      shares.width / 2 - Math.abs(c * dx + s * dy),
      shares.height / 2 - Math.abs(c * dy - s * dx),
    );
  };
  if (area.round) return spare(0, 0) >= area.width / 2 + extra - 0.02;
  const [w, h] = [area.width / 2 + extra, area.height / 2 + extra];
  return [spare(w, h), spare(-w, h), spare(w, -h), spare(-w, -h)].every((room) => room >= -0.02);
}

/** The side on which a face meets the spine or a fold. */
export const foldOf = (slot: ArtworkSlot): { side: 'left' | 'right'; name: string } | undefined =>
  slot === 'front'
    ? { side: 'left', name: 'Spine' }
    : slot === 'back'
      ? { side: 'right', name: 'Spine' }
      : slot === 'insideLeft'
        ? { side: 'right', name: 'Fold' }
        : slot === 'insideRight'
          ? { side: 'left', name: 'Fold' }
          : undefined;
