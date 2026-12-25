import { readLimited } from '@grooveframe/core/internal';
import {
  CanvasTexture,
  ClampToEdgeWrapping,
  DataTexture,
  LinearFilter,
  LinearMipmapLinearFilter,
  RedFormat,
  SRGBColorSpace,
  Texture,
} from 'three';

/** Why an image could not be shown, in words a site owner can act on. */
export class AssetError extends Error {
  readonly url: string;
  constructor(url: string, reason: string) {
    const shown = url.length > 120 ? `${url.slice(0, 120)}…` : url;
    super(`${reason}: ${shown}`);
    this.name = 'AssetError';
    this.url = url;
  }
}

const MAX_BYTES = 80_000_000;
const TIMEOUT = 30_000;

/** Only addresses that can hold an image. In particular, javascript: and file: are refused. */
export function checkUrl(url: string): URL {
  let parsed: URL;
  try {
    parsed = new URL(url, document.baseURI);
  } catch {
    throw new AssetError(url, 'Not a valid address');
  }
  if (!['https:', 'http:', 'blob:', 'data:'].includes(parsed.protocol))
    throw new AssetError(url, `Addresses starting with ${parsed.protocol} are not allowed`);
  if (parsed.protocol === 'data:' && !/^data:image\//i.test(url))
    throw new AssetError(url, 'This data address does not hold an image');
  return parsed;
}

/** Loads an image as pixels, no larger than `limit` on its longer side. */
export async function loadImage(
  url: string,
  limit: number,
  signal?: AbortSignal,
): Promise<ImageBitmap | HTMLCanvasElement> {
  const address = checkUrl(url);
  let response: Response;
  try {
    const timeout = AbortSignal.timeout(TIMEOUT);
    response = await fetch(address, {
      mode: 'cors',
      credentials: 'same-origin',
      signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
    });
  } catch (error) {
    if (signal?.aborted) throw error;
    if ((error as Error).name === 'TimeoutError')
      throw new AssetError(url, 'The image took too long to load');
    const other = address.origin !== location.origin && /^https?:$/.test(address.protocol);
    throw new AssetError(
      url,
      other
        ? 'The image could not be read. Its server must allow this site (CORS: Access-Control-Allow-Origin)'
        : 'The image could not be read',
    );
  }
  if (!response.ok) throw new AssetError(url, `The server answered ${response.status}`);
  if (Number(response.headers.get('content-length') ?? 0) > MAX_BYTES)
    throw new AssetError(url, 'The image is too large');
  const parts = await readLimited(response, MAX_BYTES).catch(() => {
    signal?.throwIfAborted();
    throw new AssetError(url, 'The image could not be read to its end');
  });
  if (!parts) throw new AssetError(url, 'The image is too large');
  const blob = new Blob(parts);
  const head = new Uint8Array(await blob.slice(0, 512).arrayBuffer());
  const kind = sniff(head);
  if (!kind) throw new AssetError(url, 'This file is not a PNG, JPEG, WebP, AVIF, GIF or SVG image');
  try {
    return kind === 'image/svg+xml'
      ? await rasterise(blob, limit)
      : await decode(blob, limit, isOpaque(kind, head));
  } catch (error) {
    if (error instanceof RangeError) throw new AssetError(url, error.message);
    throw new AssetError(url, 'The image is damaged or not supported by this browser');
  }
}

/** Kind of image by its content. Names and server headers are not trusted. */
export function sniff(bytes: Uint8Array): string | undefined {
  const text = String.fromCharCode(...bytes);
  if (text.startsWith('\x89PNG\r\n')) return 'image/png';
  if (text.startsWith('\xff\xd8\xff')) return 'image/jpeg';
  if (text.startsWith('GIF8')) return 'image/gif';
  if (text.startsWith('RIFF') && text.slice(8, 12) === 'WEBP') return 'image/webp';
  if (text.slice(4, 8) === 'ftyp' && /avi[fs]/.test(text.slice(8, 32))) return 'image/avif';
  // A comment ends at its first `-->` and nowhere else: with a choice, a file of many comments would take for ever.
  if (
    /^(?:\xef\xbb\xbf)?\s*(?:<\?xml[^>]*>\s*)?(?:<!--(?:(?!-->)[\s\S])*-->\s*)*(?:<!DOCTYPE svg[^>]*>\s*)?<svg[\s>]/i.test(
      text,
    )
  )
    return 'image/svg+xml';
  return undefined;
}

/** Pixels an image may have. Unpacked, each takes four bytes, however small the file is. */
const MAX_PIXELS = 120_000_000;

/** Size of an image, taken from the head of the file: nothing is unpacked yet. */
async function sizeOf(blob: Blob): Promise<readonly [number, number]> {
  const url = URL.createObjectURL(blob);
  const image = new Image();
  try {
    await new Promise((done, fail) => {
      image.onload = done;
      image.onerror = fail;
      image.src = url;
    });
    return [image.naturalWidth, image.naturalHeight];
  } finally {
    image.src = '';
    URL.revokeObjectURL(url);
  }
}

/** Whether an image can have no transparent pixels, by its kind and head. In doubt it may have some. */
export function isOpaque(kind: string, head: Uint8Array): boolean {
  if (kind === 'image/jpeg') return true;
  // Byte 25 of a PNG is its colour type: 0 for grey, 2 for colour, both without alpha.
  if (kind !== 'image/png' || (head[25] !== 0 && head[25] !== 2)) return false;
  // Even so, one colour can stand for "nothing". A chunk named tRNS says so, somewhere before the pixels.
  const view = new DataView(head.buffer, head.byteOffset, head.byteLength);
  for (let at = 8; at + 8 <= head.length; at += 12 + view.getUint32(at)) {
    const name = String.fromCharCode(...head.subarray(at + 4, at + 8));
    if (name === 'tRNS') return false;
    if (name === 'IDAT') return true;
  }
  return false;
}

/**
 * Gives pixels that cannot be seen the colour of those around them, and tells whether there were any. They are stored
 * black, and a texture that is shrunk mixes them in: every soft edge would get a dark line.
 */
export function bleed(data: Uint8ClampedArray, width: number, height: number): boolean {
  let hidden = false;
  for (let i = 3; i < data.length && !hidden; i += 4) hidden = data[i] === 0;
  if (!hidden) return false;
  // Mean colours of blocks, weighted by alpha: 4 by 4 pixels, then twice as wide with every level.
  const levels: { size: number; across: number; sums: Float32Array }[] = [];
  for (let size = 4; ; size *= 2) {
    const [across, down] = [Math.ceil(width / size), Math.ceil(height / size)];
    const sums = new Float32Array(across * down * 4);
    const finer = levels.at(-1);
    if (finer) {
      for (let i = 0; i < finer.sums.length; i += 4) {
        const at = i / 4;
        const to = ((Math.floor(at / finer.across) >> 1) * across + ((at % finer.across) >> 1)) * 4;
        for (let c = 0; c < 4; c++) sums[to + c] = (sums[to + c] as number) + (finer.sums[i + c] as number);
      }
    } else {
      for (let y = 0, i = 0; y < height; y++) {
        for (let x = 0; x < width; x++, i += 4) {
          const alpha = data[i + 3] as number;
          if (alpha === 0) continue;
          const to = ((y >> 2) * across + (x >> 2)) * 4;
          for (let c = 0; c < 3; c++)
            sums[to + c] = (sums[to + c] as number) + alpha * (data[i + c] as number);
          sums[to + 3] = (sums[to + 3] as number) + alpha;
        }
      }
    }
    levels.push({ size, across, sums });
    if (across === 1 && down === 1) break;
  }
  for (let y = 0, i = 0; y < height; y++) {
    for (let x = 0; x < width; x++, i += 4) {
      if (data[i + 3] !== 0) continue;
      for (const { size, across, sums } of levels) {
        const from = (Math.floor(y / size) * across + Math.floor(x / size)) * 4;
        const weight = sums[from + 3] as number;
        if (weight === 0) continue;
        for (let c = 0; c < 3; c++) data[i + c] = (sums[from + c] as number) / weight;
        break;
      }
    }
  }
  return true;
}

let honest: boolean | undefined;
/** Some browsers hand out false pixels, against tracking. Artwork must not be made from those. */
function pixelsAreTrue(): boolean {
  if (honest === undefined) {
    const context = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
    const colors = ['#ff0000', '#00ff00', '#0000ff', '#ffffff'];
    for (const [i, color] of colors.entries()) {
      if (!context) break;
      context.fillStyle = color;
      context.fillRect(i * 4, 0, 4, 16);
    }
    const data = context?.getImageData(0, 0, 16, 16).data;
    honest =
      Boolean(data) &&
      colors.every((color, i) => {
        for (let y = 0; y < 16; y++) {
          const at = (y * 16 + i * 4 + (y % 4)) * 4;
          const [r, g, b] = [data?.[at], data?.[at + 1], data?.[at + 2]].map((v) =>
            (v ?? 0).toString(16).padStart(2, '0'),
          );
          if (`#${r}${g}${b}` !== color) return false;
        }
        return true;
      });
  }
  return honest;
}

/** The image at a size, with colour behind its transparent parts. Nothing when it has none. */
async function withoutFringe(
  image: ImageBitmap | HTMLCanvasElement,
  width: number,
  height: number,
): Promise<ImageBitmap | undefined> {
  if (!pixelsAreTrue()) return undefined;
  const canvas = document.createElement('canvas');
  [canvas.width, canvas.height] = [width, height];
  const context = canvas.getContext('2d', { willReadFrequently: true });
  if (!context) return undefined;
  context.imageSmoothingQuality = 'high';
  context.drawImage(image, 0, 0, width, height);
  const pixels = context.getImageData(0, 0, width, height);
  return bleed(pixels.data, width, height)
    ? createImageBitmap(pixels, { premultiplyAlpha: 'none' })
    : undefined;
}

async function decode(blob: Blob, limit: number, opaque: boolean): Promise<ImageBitmap> {
  const [width, height] = await sizeOf(blob);
  if (width * height > MAX_PIXELS)
    throw new RangeError(`The image has ${width} by ${height} pixels, more than can be shown`);
  // The shaders mix by alpha themselves. Colours multiplied by it already would turn soft edges dark.
  const image = await createImageBitmap(blob, { premultiplyAlpha: 'none' });
  const scale = Math.min(limit / Math.max(image.width, image.height), 1);
  const w = Math.max(Math.round(image.width * scale), 1);
  const h = Math.max(Math.round(image.height * scale), 1);
  const filled = opaque ? undefined : await withoutFringe(image, w, h);
  if (filled) {
    image.close();
    return filled;
  }
  if (scale === 1) return image;
  const small = await createImageBitmap(image, {
    resizeWidth: w,
    resizeHeight: h,
    resizeQuality: 'high',
    premultiplyAlpha: 'none',
  });
  image.close();
  return small;
}

/**
 * Pixels for a drawing without a size of its own. The memory is limited, not the length: a spine is a hundred times as long
 * as it is high and may use the longest texture there is.
 */
export function rasterSize(width: number, height: number, limit: number): readonly [number, number] {
  const side = limit >= 4096 ? 3072 : Math.min(limit, 2048);
  const scale = Math.min(limit / Math.max(width, height), side / Math.sqrt(width * height));
  return [Math.max(Math.round(width * scale), 1), Math.max(Math.round(height * scale), 1)];
}

/** SVG goes through an <img>, where browsers run no scripts and load nothing from outside. */
async function drawing(source: Blob): Promise<HTMLImageElement> {
  const url = URL.createObjectURL(new Blob([source], { type: 'image/svg+xml' }));
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    return image;
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** A length that means the same everywhere, which a percentage or `auto` does not. */
const LENGTH = /^\s*\+?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?(?:px|pt|pc|mm|cm|q|in|em|ex|rem|ch)?\s*$/i;

/**
 * The same drawing with its size written down, or nothing if it states one. Without it Firefox knows the size but draws
 * only a small copy in the middle of the canvas.
 */
async function withSize(source: Blob, width: number, height: number): Promise<Blob | undefined> {
  // Nothing in a parsed document runs or loads.
  const page = new DOMParser().parseFromString(await source.text(), 'image/svg+xml');
  const root = page.documentElement;
  if (root.localName !== 'svg') return undefined;
  if (['width', 'height'].every((name) => LENGTH.test(root.getAttribute(name) ?? ''))) return undefined;
  root.setAttribute('width', String(width));
  root.setAttribute('height', String(height));
  return new Blob([new XMLSerializer().serializeToString(page)]);
}

async function rasterise(blob: Blob, limit: number): Promise<HTMLCanvasElement | ImageBitmap> {
  let image = await drawing(blob);
  const [width, height] = [image.naturalWidth || 1000, image.naturalHeight || 1000];
  // A page whose policy asks for trusted types refuses to parse. The drawing is then used as it is.
  const sized = await withSize(blob, width, height).catch(() => undefined);
  if (sized) image = await drawing(sized);
  const canvas = document.createElement('canvas');
  [canvas.width, canvas.height] = rasterSize(width, height, limit);
  canvas.getContext('2d')?.drawImage(image, 0, 0, canvas.width, canvas.height);
  return (await withoutFringe(canvas, canvas.width, canvas.height)) ?? canvas;
}

/** A texture for sRGB artwork. Row 0 is the top of the image; the artwork matrix accounts for that. */
export function artworkTexture(image: ImageBitmap | HTMLCanvasElement, anisotropy: number): Texture {
  const texture = image instanceof HTMLCanvasElement ? new CanvasTexture(image) : new Texture(image);
  texture.colorSpace = SRGBColorSpace;
  texture.flipY = false;
  texture.anisotropy = anisotropy;
  texture.minFilter = LinearMipmapLinearFilter;
  texture.wrapS = texture.wrapT = ClampToEdgeWrapping;
  texture.needsUpdate = true;
  return texture;
}

/** Shares textures between the viewers of a page and frees each one when its last user is gone. */
export class TextureCache {
  readonly #entries = new Map<string, { users: number; ready: Promise<Texture>; texture?: Texture }>();
  readonly #limit: number;
  readonly #anisotropy: number;
  constructor(limit: number, anisotropy: number) {
    this.#limit = limit;
    this.#anisotropy = anisotropy;
  }

  acquire(url: string): Promise<Texture> {
    const known = this.#entries.get(url);
    if (known) {
      known.users++;
      return known.ready;
    }
    const entry: { users: number; ready: Promise<Texture>; texture?: Texture } = {
      users: 1,
      ready: loadImage(url, this.#limit).then((image) => {
        const texture = artworkTexture(image, this.#anisotropy);
        entry.texture = texture;
        if (entry.users === 0) this.#free(url, entry);
        return texture;
      }),
    };
    this.#entries.set(url, entry);
    // A failed image may work next time, for instance after the network returns.
    entry.ready.catch(() => {
      if (this.#entries.get(url) === entry) this.#entries.delete(url);
    });
    return entry.ready;
  }

  release(url: string): void {
    const entry = this.#entries.get(url);
    if (!entry) return;
    entry.users--;
    if (entry.users <= 0) {
      this.#entries.delete(url);
      if (entry.texture) this.#free(url, entry);
    }
  }

  #free(url: string, entry: { texture?: Texture }): void {
    const image = entry.texture?.image as { close?: () => void } | undefined;
    entry.texture?.dispose();
    image?.close?.();
    if (this.#entries.get(url) === entry) this.#entries.delete(url);
  }

  get size(): number {
    return this.#entries.size;
  }
}

/** Distance in pixels from every pixel to the nearest one inside the shape (Felzenszwalb and Huttenlocher, 2012). */
export function distanceTo(inside: (i: number) => boolean, width: number, height: number): Float32Array {
  const far = 1e12;
  const grid = new Float64Array(width * height);
  for (let i = 0; i < grid.length; i++) grid[i] = inside(i) ? 0 : far;
  const n = Math.max(width, height);
  const f = new Float64Array(n);
  const v = new Int32Array(n);
  const z = new Float64Array(n + 1);
  const line = (start: number, step: number, count: number) => {
    for (let i = 0; i < count; i++) f[i] = grid[start + i * step] as number;
    let k = 0;
    v[0] = 0;
    z[0] = -far;
    z[1] = far;
    for (let q = 1; q < count; q++) {
      let s = 0;
      for (;;) {
        const p = v[k] as number;
        s = ((f[q] as number) + q * q - ((f[p] as number) + p * p)) / (2 * q - 2 * p);
        if (s > (z[k] as number) || k === 0) break;
        k--;
      }
      if (s <= (z[k] as number)) k = -1;
      k++;
      v[k] = q;
      z[k] = k === 0 ? -far : s;
      z[k + 1] = far;
    }
    k = 0;
    for (let q = 0; q < count; q++) {
      while ((z[k + 1] as number) < q) k++;
      const p = v[k] as number;
      grid[start + q * step] = (q - p) ** 2 + (f[p] as number);
    }
  };
  for (let x = 0; x < width; x++) line(x, width, height);
  for (let y = 0; y < height; y++) line(y * width, 1, width);
  return Float32Array.from(grid, (value) => Math.sqrt(value));
}

export interface Outline {
  readonly texture: DataTexture;
  /** Millimetres between the texture's values 0 and 1. */
  readonly range: number;
}

/**
 * Outline of a die-cut sticker: the image's opaque part, grown by a blank border. `patch` is the size of the area
 * covered, `print` the size of the image in its middle, both in millimetres.
 */
export function dieCutOutline(
  image: CanvasImageSource,
  patch: readonly [number, number],
  print: readonly [number, number],
  border: number,
): Outline {
  const scale = 320 / Math.max(...patch);
  const [w, h] = patch.map((side) => Math.max(Math.round(side * scale), 8)) as [number, number];
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const c = canvas.getContext('2d', { willReadFrequently: true }) as CanvasRenderingContext2D;
  c.drawImage(
    image,
    w / 2 - (print[0] * scale) / 2,
    h / 2 - (print[1] * scale) / 2,
    print[0] * scale,
    print[1] * scale,
  );
  const { data } = c.getImageData(0, 0, w, h);
  const opaque = (i: number) => (data[i * 4 + 3] as number) > 127;
  const [out, inwards] = [distanceTo(opaque, w, h), distanceTo((i) => !opaque(i), w, h)];
  const range = 16;
  const values = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      const mm = ((out[i] as number) - (inwards[i] as number)) / scale - border;
      // Texture rows run upwards, image rows downwards.
      values[(h - 1 - y) * w + x] = Math.min(Math.max(0.5 - mm / range, 0), 1) * 255;
    }
  }
  const texture = new DataTexture(values, w, h, RedFormat);
  texture.minFilter = texture.magFilter = LinearFilter;
  texture.unpackAlignment = 1;
  texture.needsUpdate = true;
  return { texture, range };
}

/** Pixels for the packed masks: 2048 on the longer side, whatever the shape. */
export const maskSize = (aspect: number): readonly [number, number] => [
  Math.max(Math.round(2048 * Math.min(aspect, 1)), 1),
  Math.max(Math.round(2048 / Math.max(aspect, 1)), 1),
];

/**
 * Packs up to three images into the channels of one texture: varnish, foil, relief. `clean` tells which of them are black
 * and white only, but for the soft pixels along their edges. `aspect` is the shape of the cover picture: the images fill it
 * as they would the cover, and are then cropped with it.
 */
export function maskTexture(
  images: readonly (CanvasImageSource | undefined)[],
  aspect: number,
): { texture: Texture; clean: boolean[] } {
  const [w, h] = maskSize(aspect);
  const clean: boolean[] = [];
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const c = canvas.getContext('2d', { willReadFrequently: true }) as CanvasRenderingContext2D;
  const packed = new Uint8ClampedArray(w * h * 4).fill(255);
  images.forEach((image, channel) => {
    // Without an image there is nothing to measure.
    if (!image) {
      for (let i = channel; i < packed.length; i += 4) packed[i] = 0;
      clean.push(false);
      return;
    }
    c.clearRect(0, 0, w, h);
    const { width, height } = image as { width: number; height: number };
    const scale = Math.max(w / width, h / height);
    c.drawImage(image, (w - width * scale) / 2, (h - height * scale) / 2, width * scale, height * scale);
    const { data } = c.getImageData(0, 0, w, h);
    let grey = 0;
    for (let i = 0; i < data.length; i += 4) {
      const light =
        0.2126 * (data[i] as number) + 0.7152 * (data[i + 1] as number) + 0.0722 * (data[i + 2] as number);
      const value = (light * (data[i + 3] as number)) / 255;
      packed[i + channel] = value;
      if (value > 20 && value < 235) {
        // Inside a grey area the next pixel but two is grey as well; across an edge it is not.
        const next = packed[i + channel - 12] as number;
        if (i >= 12 && next > 20 && next < 235) grey++;
      }
    }
    clean.push(grey < 0.01 * w * h);
  });
  c.putImageData(new ImageData(packed, w, h), 0, 0);
  const texture = new CanvasTexture(canvas);
  texture.flipY = false;
  texture.anisotropy = 4;
  return { texture, clean };
}
