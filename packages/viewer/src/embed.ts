import { compactConfig, type GrooveframeInput } from '@grooveframe/core';
import { type Loose, resolveUrls } from './input.js';

/** Packs a configuration into text that is safe in an address: UTF-8 JSON as base64 with "-" and "_". */
export function encodeConfig(config: GrooveframeInput): string {
  const bytes = new TextEncoder().encode(JSON.stringify(compactConfig(config)));
  let text = '';
  for (let i = 0; i < bytes.length; i += 8192) text += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return btoa(text).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
}

/** Reads what `encodeConfig` wrote. The result is unchecked, like any configuration from outside. */
export function decodeConfig(text: string): unknown {
  try {
    const plain = atob(text.replaceAll('-', '+').replaceAll('_', '/'));
    return JSON.parse(new TextDecoder().decode(Uint8Array.from(plain, (char) => char.charCodeAt(0))));
  } catch {
    throw new Error('The configuration in this address is damaged.');
  }
}

export interface EmbedOptions {
  /** Address of the iframe page, `embed.html`. */
  readonly page: string;
  /** Text for people who cannot see the picture. Also the title of the frame. */
  readonly alt?: string;
  readonly interaction?: 'drag' | 'follow' | 'none';
  readonly controls?: 'auto' | 'always' | 'full' | 'none';
  /** Address of a picture shown until the record is ready. */
  readonly poster?: string;
}

/** Longest address that browsers and servers in use take without cutting it. */
const LONGEST = 30_000;

/**
 * Address of a page that shows this configuration and nothing else, for an iframe. The configuration sits behind the "#",
 * so it is never sent to a server. Images must have public addresses: files embedded in the configuration do not fit. On a
 * page, addresses are completed as seen from that page; elsewhere they must be complete, as the frame lies in another place.
 */
export function embedUrl(config: GrooveframeInput, { page, ...options }: EmbedOptions): string {
  const base = globalThis.document?.baseURI;
  const url = new URL(page, base);
  for (const [name, value] of Object.entries(options))
    if (value) url.searchParams.set(name, name === 'poster' && base ? new URL(value, base).href : value);
  url.hash = encodeConfig(base ? resolveUrls(config as Loose, base) : config);
  if (url.href.length > LONGEST)
    throw new RangeError(
      'This configuration is too long for an address. Give its images public addresses, or save it as a file and use the src option of the page.',
    );
  return url.href;
}
