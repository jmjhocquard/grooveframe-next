/** What a project started from. Only what differs from it is marked as changed, and a reset leads back to it. */
import { type GrooveframeConfig, parseConfig, type StickerConfig } from '@grooveframe/core';
import { ruleOf, valueAt } from './paths.js';

/** A sticker as it is when it is added. */
export const newSticker = (index: number, film: boolean): StickerConfig =>
  parseConfig({
    stickers: [
      { name: `Sticker ${index + 1}`, text: 'New\nsticker', on: film ? 'film' : 'board', x: 90, y: 90 },
    ],
  }).config.stickers[0] as StickerConfig;

/** The place for one more sticker on a face: as near to the wanted one as it can be without lying on another, in steps of its own. */
export function freePlace(
  taken: readonly StickerConfig[],
  wanted: Pick<StickerConfig, 'x' | 'y' | 'surface'>,
  step: number,
): { x: number; y: number } {
  const free = (x: number, y: number) =>
    !taken.some((one) => one.surface === wanted.surface && Math.hypot(one.x - x, one.y - y) < step - 0.5);
  // Towards the middle first and then below, so that it stays on the smallest sleeve.
  const [right, up] = [wanted.x > 0 ? -step : step, wanted.y > 0 ? -step : step];
  for (let row = 0; row < 4; row++)
    for (let column = 0; column < 4; column++) {
      const [x, y] = [wanted.x + column * right, wanted.y + row * up];
      if (free(x, y)) return { x, y };
    }
  return { x: wanted.x, y: wanted.y };
}

const ART = /^((?:records\.\d+\.)?artwork\.\w+)\.\w+$/;

/** The value a setting had when the project started, or the default of the format where that start says nothing about it. */
export function startValue(config: GrooveframeConfig, start: GrooveframeConfig, path: string): unknown {
  const [, art] = ART.exec(path) ?? [];
  // How another image was placed means nothing for this one.
  const same = !art || valueAt(start, `${art}.src`) === valueAt(config, `${art}.src`);
  const value = same ? valueAt(start, path) : undefined;
  const [, index, key] = /^stickers\.(\d+)\.(\w+)$/.exec(path) ?? [];
  if (value === undefined && key)
    return newSticker(Number(index), config.film.enabled)[key as keyof StickerConfig];
  return value === undefined ? ruleOf(path).default : value;
}

/** Whether a value has been changed since. The values of a clip are its content: there is nothing they could go back to. */
export const isChanged = (config: GrooveframeConfig, start: GrooveframeConfig, path: string): boolean =>
  !path.startsWith('animation.clips.') &&
  JSON.stringify(valueAt(config, path)) !== JSON.stringify(startValue(config, start, path));
