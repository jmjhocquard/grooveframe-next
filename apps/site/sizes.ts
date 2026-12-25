/** Sizes of the printed faces for the guide, measured on the geometry that is drawn. */
import { type ArtworkSlot, parseConfig } from '@grooveframe/core';
import { buildPackage, recordDimensions } from '@grooveframe/core/internal';

export const FACES: readonly {
  readonly slot: ArtworkSlot;
  readonly about: string;
  readonly on: 'sleeve' | 'gatefold' | 'record';
}[] = [
  { slot: 'front', about: 'Front', on: 'sleeve' },
  { slot: 'back', about: 'Back', on: 'sleeve' },
  { slot: 'spine', about: 'Spine, read from the side with the front to the right', on: 'sleeve' },
  { slot: 'spine', about: 'Spine of a gatefold', on: 'gatefold' },
  { slot: 'insideLeft', about: 'Gatefold, inside left', on: 'gatefold' },
  { slot: 'insideRight', about: 'Gatefold, inside right', on: 'gatefold' },
  { slot: 'innerFront', about: 'Inner sleeve, front', on: 'sleeve' },
  { slot: 'innerBack', about: 'Inner sleeve, back', on: 'sleeve' },
  { slot: 'labelA', about: 'Label, side A', on: 'record' },
  { slot: 'labelB', about: 'Label, side B', on: 'record' },
  { slot: 'discA', about: 'Picture disc, side A', on: 'record' },
  { slot: 'discB', about: 'Picture disc, side B', on: 'record' },
];

const mm = (value: number) => String(Math.round(value * 10) / 10);
const flat = (size: 7 | 10 | 12, type: 'sleeve' | 'gatefold') => {
  const found = new Map<string, string>();
  for (const { surfaces } of buildPackage(parseConfig({ size, packaging: { type } }).config).parts)
    for (const { surface } of surfaces) {
      if (surface.kind === 'paper')
        found.set(surface.slot, `${mm(surface.area[0])} × ${mm(surface.area[1])}`);
      // The strip in the fold of a gatefold has no picture of its own: both inside pictures run onto it.
      if (surface.kind !== 'print' || surface.seam) continue;
      const [width, height] = surface.area;
      if (surface.slot === 'spine') found.set('spine', `${mm(height)} × ${mm(width)}`);
      else found.set(surface.slot, `${mm(surface.picture?.width ?? width)} × ${mm(height)}`);
      if (surface.spine) found.set('spine', `${mm(height)} × ${mm(surface.spine.depth)}`);
    }
  return found;
};

/** Width and height of each of `FACES` for one size of record, spines lying down. */
export function faceSizes(size: 7 | 10 | 12): string[] {
  const { label, radius } = recordDimensions({ size, weight: 'standard', largeHole: false });
  const sheets = { sleeve: flat(size, 'sleeve'), gatefold: flat(size, 'gatefold') };
  return FACES.map(({ slot, on }) => {
    if (on === 'record') return `${mm(2 * (slot.startsWith('label') ? label : radius))} round`;
    const found = sheets[on].get(slot);
    if (!found) throw new Error(`No ${slot} on a ${on} of ${size} inches.`);
    return found;
  });
}
