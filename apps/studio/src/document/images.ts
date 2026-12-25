/** Imported images while the studio is open: their addresses for the page and their sizes. */
import { hashOf, type Library } from './library.js';
import { assetName, assetsOf, type Project } from './project.js';

export interface HeldImage {
  /** `blob:` address, valid until the page is closed. */
  readonly address: string;
  readonly width: number;
  readonly height: number;
  readonly type: string;
}

const TYPES = ['image/png', 'image/jpeg', 'image/webp', 'image/avif', 'image/gif', 'image/svg+xml'];
export const ACCEPT = TYPES.join(',');
const MAX_BYTES = 60_000_000;
const MAX_PIXELS = 120_000_000;

export async function sizeOf(address: string): Promise<{ width: number; height: number }> {
  const image = new Image();
  await new Promise((done, fail) => {
    image.onload = done;
    image.onerror = fail;
    image.src = address;
  });
  // Unpacking tells whether the file is whole, but an image too large for the engine may be too large for the memory.
  if (image.naturalWidth * image.naturalHeight > MAX_PIXELS) throw new RangeError('too many pixels');
  await image.decode();
  return { width: image.naturalWidth || 1000, height: image.naturalHeight || 1000 };
}

export class Images {
  readonly #library: Library;
  readonly #held = new Map<string, HeldImage>();
  /** Images that stay at an address of their own, once their size is known. */
  readonly #remote = new Map<string, HeldImage | undefined>();
  /** Called when the size of such an image has become known. */
  onMeasured: () => void = () => {};
  /** How many pieces of work are taking images in. Until they are done, nothing may refer to those images. */
  adding = 0;
  constructor(library: Library) {
    this.#library = library;
  }

  /** An image at a public address. Nothing at first; `onMeasured` tells when to ask again. */
  at(address: string): HeldImage | undefined {
    if (!this.#remote.has(address)) {
      this.#remote.set(address, undefined);
      sizeOf(address).then(
        (size) => {
          this.#remote.set(address, { address, type: '', ...size });
          this.onMeasured();
        },
        // The engine says what is wrong with it.
        () => {},
      );
    }
    return this.#remote.get(address);
  }

  get(hash: string): HeldImage | undefined {
    return this.#held.get(hash);
  }

  /** Does something that takes images in, and keeps them from being cleaned away until it is done. */
  async taking<T>(work: () => Promise<T>): Promise<T> {
    this.adding++;
    try {
      return await work();
    } finally {
      this.adding--;
    }
  }

  /** Keeps an image and gives the name by which a configuration refers to it. Throws a sentence that can be shown. */
  async add(blob: Blob, name = 'This file'): Promise<string> {
    // Without what may follow it, such as `;charset=utf-8`.
    const type =
      blob.type.replace(/\s*;.*/, '').toLowerCase() || (/\.svg$/i.test(name) ? 'image/svg+xml' : '');
    if (!TYPES.includes(type)) throw new Error(`${name} is not a PNG, JPEG, WebP, AVIF, GIF or SVG image.`);
    if (blob.size > MAX_BYTES)
      throw new Error(`${name} is larger than 60 MB. Save it at a lower resolution.`);
    const image = blob.type === type ? blob : new Blob([blob], { type });
    return this.taking(async () => {
      const hash = await hashOf(image);
      // Only what can be shown is worth the room.
      await this.#hold(hash, image).catch((error: Error) => {
        if (error instanceof RangeError)
          throw new Error(`${name} has more than 120 million pixels. Save it at a lower resolution.`);
        throw new Error(`${name} is damaged, or this browser cannot read it.`);
      });
      await this.#library.addImage(hash, image).catch(() => {
        throw new Error(
          `This browser has no room left for ${name}. Delete projects that you no longer need, or use a smaller image.`,
        );
      });
      return assetName(hash);
    });
  }

  async #hold(hash: string, blob: Blob): Promise<void> {
    if (this.#held.has(hash)) return;
    const address = URL.createObjectURL(blob);
    try {
      this.#held.set(hash, { address, type: blob.type, ...(await sizeOf(address)) });
    } catch (error) {
      URL.revokeObjectURL(address);
      throw error;
    }
  }

  /** Fetches the stored images of a project. Those that are missing are counted. */
  async open({ config }: Project): Promise<number> {
    const found = await Promise.all(
      assetsOf(config).map(async (hash) => {
        if (this.#held.has(hash)) return true;
        const blob = await this.#library.image(hash);
        if (!blob) return false;
        return this.#hold(hash, blob).then(
          () => true,
          () => false,
        );
      }),
    );
    return found.filter((each) => !each).length;
  }

  /** A stored image as a `data:` address, for files. */
  async data(hash: string): Promise<string | undefined> {
    const blob = await this.blob(hash);
    if (!blob) return undefined;
    return new Promise((done, fail) => {
      const reader = new FileReader();
      reader.onload = () => done(reader.result as string);
      reader.onerror = () => fail(reader.error);
      reader.readAsDataURL(blob);
    });
  }

  /** The image itself. When the browser's storage fails, the page still has what it shows. */
  async blob(hash: string): Promise<Blob | undefined> {
    const stored = await this.#library.image(hash).catch(() => undefined);
    if (stored) return stored;
    const held = this.#held.get(hash);
    return held && (await fetch(held.address)).blob().catch(() => undefined);
  }
}
