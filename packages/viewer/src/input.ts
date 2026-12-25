import type { GrooveframeInput } from '@grooveframe/core';
import { readLimited } from '@grooveframe/core/internal';

/** Any configuration as it arrives from a page: nothing about it is certain yet. */
export type Loose = { [key: string]: unknown };

export const isObject = (value: unknown): value is Loose =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** Lays one configuration over another. Lists and single values are replaced whole. */
export function merge(base: Loose, over: Loose): Loose {
  const out: Loose = { ...base };
  for (const [key, value] of Object.entries(over)) {
    if (key === '__proto__') continue;
    const below = out[key];
    out[key] = isObject(value) && isObject(below) ? merge(below, value) : value;
  }
  return out;
}

/** Attributes that stand for a common setting, so that simple pages need no JSON. */
export const SHORTHANDS = [
  'front',
  'back',
  'spine',
  'label',
  'vinyl',
  'packaging',
  'film',
  'camera',
  'lighting',
  'background',
  'animation',
] as const;
export type Shorthand = (typeof SHORTHANDS)[number];

/** Turns shorthand attributes into a configuration, all but `animation`, which depends on the rest. */
export function fromShorthands(read: (name: Shorthand) => string | null): Loose {
  const out: Loose = {};
  const put = (value: unknown, ...path: string[]) => {
    let at = out;
    for (const key of path.slice(0, -1)) {
      at[key] ??= {};
      at = at[key] as Loose;
    }
    at[path.at(-1) as string] = value;
  };
  for (const name of SHORTHANDS) {
    const value = read(name);
    if (value === null) continue;
    if (name === 'film') put(value !== 'false', 'film', 'enabled');
    else if (value === '') continue;
    else if (name === 'label') put({ src: value }, 'artwork', 'labelA');
    else if (name === 'front' || name === 'back' || name === 'spine') put({ src: value }, 'artwork', name);
    else if (name === 'vinyl') {
      const colors = value.trim().split(/[\s,]+/);
      // A solid record shows one colour only, so several mean a pattern.
      out['records'] = [
        { ...(colors.length > 1 && { pattern: 'splatter' }), colors: colors.map((color) => ({ color })) },
      ];
    } else if (name === 'packaging') put(value, 'packaging', 'type');
    else if (name === 'background') {
      if (value === 'transparent') put(true, 'background', 'transparent');
      else put(value, 'background', 'color');
    } else if (name !== 'animation') put(value, name, 'preset');
  }
  return out;
}

/** Makes the image addresses of a configuration absolute, so that a JSON file can name images beside itself. */
export function resolveUrls(config: Loose, base: string): Loose {
  const absolute = (value: unknown) => {
    if (typeof value !== 'string' || value === '') return value;
    try {
      return new URL(value, base).href;
    } catch {
      return value;
    }
  };
  const withSrc = (value: unknown) =>
    isObject(value) && 'src' in value ? { ...value, src: absolute(value['src']) } : value;
  const out = { ...config };
  const withArtwork = (value: unknown) =>
    isObject(value) && isObject(value['artwork'])
      ? {
          ...value,
          artwork: Object.fromEntries(
            Object.entries(value['artwork']).map(([slot, art]) => [slot, withSrc(art)]),
          ),
        }
      : value;
  Object.assign(out, withArtwork(out));
  if (Array.isArray(out['records'])) out['records'] = out['records'].map(withArtwork);
  if (Array.isArray(out['stickers'])) out['stickers'] = out['stickers'].map(withSrc);
  if (isObject(out['packaging'])) {
    const packaging = { ...out['packaging'] };
    for (const key of ['spotGloss', 'foil', 'emboss'])
      if (key in packaging) packaging[key] = absolute(packaging[key]);
    out['packaging'] = packaging;
  }
  return out;
}

const MAX_CONFIG = 2_000_000;

/** Reads a configuration file. */
export async function loadConfig(url: string, signal: AbortSignal): Promise<Loose> {
  const address = new URL(url, document.baseURI);
  if (!['https:', 'http:', 'blob:', 'data:'].includes(address.protocol))
    throw new Error(`A configuration cannot be loaded from ${address.protocol}`);
  const patience = AbortSignal.any([signal, AbortSignal.timeout(30_000)]);
  const response = await fetch(address, { signal: patience, credentials: 'same-origin' }).catch(
    (error: Error) => {
      if (signal.aborted) throw error;
      if (patience.aborted) throw new Error(`The configuration took too long to load: ${address.href}`);
      throw new Error(
        `The configuration could not be read: ${address.href}. Its server must be reachable and allow this site (CORS).`,
      );
    },
  );
  if (!response.ok)
    throw new Error(`The configuration could not be read: the server answered ${response.status}.`);
  const parts = await readLimited(response, MAX_CONFIG).catch((error: Error) => {
    if (signal.aborted) throw error;
    throw new Error(`The configuration could not be read to its end: ${address.href}`);
  });
  if (!parts) throw new Error('The configuration file is too large.');
  const text = await new Blob(parts).text();
  return resolveUrls(parseJson(text), address.protocol.startsWith('http') ? response.url : document.baseURI);
}

export function parseJson(text: string): Loose {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch (error) {
    throw new Error(`The configuration is not valid JSON: ${(error as Error).message}`);
  }
  if (!isObject(value)) throw new Error('The configuration must be a JSON object.');
  return value;
}

export type { GrooveframeInput };
