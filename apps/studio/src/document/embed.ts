/** What a web page needs: the short configuration, its images as files, and the lines to paste. */
import { compactConfig, type GrooveframeInput } from '@grooveframe/core';
import type { HeldImage } from './images.js';
import { assetHash, assetsOf, withAddresses } from './project.js';

const ENDINGS: Readonly<Record<string, string>> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/webp': 'webp',
  'image/avif': 'avif',
  'image/gif': 'gif',
  'image/svg+xml': 'svg',
};
const dashed = (name: string) =>
  name
    .replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`)
    .replace(/[^a-z0-9]+/gi, '-')
    .replace(/^-|-$/g, '')
    .toLowerCase();

/** A file name for every stored image, after the place it is used in first. */
export function fileNames(
  config: GrooveframeInput,
  get: (hash: string) => HeldImage | undefined,
): Map<string, string> {
  const places = new Map<string, string>();
  const note = (address: string | undefined, place: string) => {
    const hash = address && assetHash(address);
    if (hash && !places.has(hash)) places.set(hash, dashed(place));
  };
  for (const [slot, art] of Object.entries(config.artwork ?? {})) note(art?.src, slot);
  for (const [i, record] of (config.records ?? []).entries())
    for (const [slot, art] of Object.entries(record.artwork ?? {})) note(art?.src, `record-${i + 1}-${slot}`);
  note(config.packaging?.spotGloss, 'spot-varnish');
  note(config.packaging?.foil, 'foil');
  note(config.packaging?.emboss, 'emboss');
  for (const [i, sticker] of (config.stickers ?? []).entries()) note(sticker.src, `sticker-${i + 1}`);
  return new Map(
    assetsOf(config).map((hash) => {
      const ending = ENDINGS[get(hash)?.type ?? ''] ?? 'png';
      return [hash, `${places.get(hash) ?? hash.slice(0, 8)}.${ending}`];
    }),
  );
}

/** The configuration as a page uses it. `folder` is where its images will be. */
export function publicConfig(
  config: GrooveframeInput,
  folder: string,
  names: ReadonlyMap<string, string>,
): GrooveframeInput {
  const base = folder && !folder.endsWith('/') ? `${folder}/` : folder;
  return withAddresses(compactConfig(config), (hash) => {
    const name = names.get(hash);
    return name && `${base}${name}`;
  });
}

const escaped = (text: string) =>
  text.replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
/** JSON that cannot end the script element that holds it. */
const inScript = (value: unknown) => JSON.stringify(value, null, 2).replaceAll('<', '\\u003c');

export const elementCode = (config: GrooveframeInput, alt: string, script: string): string =>
  `<script type="module" src="${escaped(script)}"></script>

<groove-frame alt="${escaped(alt)}">
  <script type="application/json">
${inScript(config).replace(/^/gm, '  ')}
  </script>
</groove-frame>`;

export const frameCode = (address: string, alt: string): string =>
  `<iframe src="${escaped(address)}" title="${escaped(alt)}"
  style="width: 100%; aspect-ratio: 1; border: 0" loading="lazy" allow="fullscreen"></iframe>`;
