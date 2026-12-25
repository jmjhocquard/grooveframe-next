import type { Texture } from 'three';
import { AssetError, type TextureCache } from './assets.js';

interface Held {
  /** Tells one loading of an address from the next one of the same address. */
  readonly id: number;
  /** Resolves when the image is there or has failed. Never rejects. */
  readonly settled: Promise<void>;
  texture?: Texture;
  failure?: string;
}

/** The images of one scene: which are wanted, which are there, and which could not be shown. */
export class SceneImages {
  readonly #cache: Pick<TextureCache, 'acquire' | 'release'>;
  readonly #held = new Map<string, Held>();
  /** Address last shown in each place. */
  readonly #shown = new Map<string, string>();
  #ids = 0;
  #round = 0;

  constructor(cache: Pick<TextureCache, 'acquire' | 'release'>) {
    this.#cache = cache;
  }

  /**
   * Resolves when every one of these images is there or has failed, also those that an earlier call began to load.
   * `changed` is called for each that this call began and that is still wanted. A failed image is tried again.
   */
  async want(addresses: readonly string[], changed: () => void): Promise<void> {
    const round = ++this.#round;
    const waits = addresses.map((src) => {
      const known = this.#held.get(src);
      if (known && known.failure === undefined) return known.settled;
      return this.#begin(src, changed).settled;
    });
    await Promise.all(waits);
    // Images no longer used are let go only after the new ones are in place, and only by the newest call: an older one
    // does not know what is wanted by now.
    if (round !== this.#round) return;
    for (const src of [...this.#held.keys()]) if (!addresses.includes(src)) this.#drop(src);
  }

  #begin(src: string, changed: () => void): Held {
    // Of two loadings of the same address, only the one that is registered may do anything.
    const current = () => this.#held.get(src) === held;
    const held: Held = {
      id: ++this.#ids,
      settled: this.#cache.acquire(src).then(
        (texture) => {
          if (!current()) return;
          held.texture = texture;
          changed();
        },
        (error: unknown) => {
          if (!current()) return;
          held.failure =
            error instanceof AssetError
              ? error.message
              : `The image could not be shown: ${src.slice(0, 120)}`;
          changed();
        },
      ),
    };
    this.#held.set(src, held);
    return held;
  }

  #drop(src: string): void {
    const held = this.#held.get(src);
    this.#held.delete(src);
    // The cache has already forgotten a failed image.
    if (held && held.failure === undefined) this.#cache.release(src);
  }

  /** The image for a place. While a new one loads, the place keeps the one it had. */
  at(place: string, src: string | undefined): Texture | undefined {
    const held = src ? this.#held.get(src) : undefined;
    if (!src || held?.failure !== undefined) {
      this.#shown.delete(place);
      return undefined;
    }
    if (held?.texture) this.#shown.set(place, src);
    return this.#held.get(this.#shown.get(place) ?? '')?.texture;
  }

  /** Changes whenever one of these images arrives or fails. */
  state(addresses: readonly string[]): readonly number[] {
    return addresses.map((src) => {
      const held = this.#held.get(src);
      return held?.texture ? held.id : held?.failure === undefined ? 0 : -held.id;
    });
  }

  /** Why images of this list could not be shown. */
  failures(addresses: readonly string[]): string[] {
    return addresses.flatMap((src) => this.#held.get(src)?.failure ?? []);
  }

  dispose(): void {
    this.#round++;
    for (const src of [...this.#held.keys()]) this.#drop(src);
  }
}
