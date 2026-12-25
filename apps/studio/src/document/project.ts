/** What the studio edits: a complete configuration with a title. Images are named by content, not by address. */
import {
  compactConfig,
  type GrooveframeConfig,
  type GrooveframeInput,
  type Issue,
  parseConfig,
} from '@grooveframe/core';

export interface Project {
  readonly title: string;
  readonly config: GrooveframeConfig;
}

/** File format of a saved project. */
export const PROJECT_VERSION = 1;
const PREFIX = 'asset:';

export const newProject = (title = 'Untitled record', input: GrooveframeInput = {}): Project => ({
  title,
  config: parseConfig(input).config,
});

export const assetName = (hash: string): string => `${PREFIX}${hash}`;
export const assetHash = (text: string): string | undefined =>
  text.startsWith(PREFIX) ? text.slice(PREFIX.length) : undefined;

/** The places of a configuration that hold the address of an image. */
const isImageKey = (key: string) => ['src', 'spotGloss', 'foil', 'emboss'].includes(key);

function mapImages<T>(value: T, change: (address: string) => string): T {
  const visit = (each: unknown, key: string): unknown => {
    if (typeof each === 'string') return isImageKey(key) && each ? change(each) : each;
    if (Array.isArray(each)) return each.map((item) => visit(item, ''));
    if (typeof each === 'object' && each !== null)
      return Object.fromEntries(Object.entries(each).map(([name, inner]) => [name, visit(inner, name)]));
    return each;
  };
  return visit(value, '') as T;
}

/** Hashes of all stored images that a configuration uses, each once. */
export function assetsOf(config: GrooveframeInput): string[] {
  const found = new Set<string>();
  mapImages(config, (address) => {
    const hash = assetHash(address);
    if (hash) found.add(hash);
    return address;
  });
  return [...found];
}

/** Servers from which a configuration loads images. */
export function hostsOf(config: GrooveframeInput): string[] {
  const found = new Set<string>();
  mapImages(config, (address) => {
    // As the browser reads it: `//host/a.png` and `HTTPS:host` lead outside as well.
    const url = URL.parse(address, globalThis.location?.href ?? 'http://here.invalid/');
    if (url && /^https?:$/.test(url.protocol) && url.host !== (globalThis.location?.host ?? 'here.invalid'))
      found.add(url.host);
    return address;
  });
  return [...found];
}

/**
 * Replaces the names of stored images by addresses: `blob:` for the stage, `data:` for a file. An image without an address is left
 * out, so that the rest of the product still shows.
 */
export const withAddresses = (
  config: GrooveframeInput,
  addressOf: (hash: string) => string | undefined,
): GrooveframeInput =>
  mapImages(config, (address) => {
    const hash = assetHash(address);
    return hash ? (addressOf(hash) ?? '') : address;
  });

export interface ProjectFile {
  readonly grooveframe: 'project';
  readonly version: number;
  readonly title: string;
  readonly config: GrooveframeInput;
  /** Images by hash, as `data:` addresses. */
  readonly assets: Readonly<Record<string, string>>;
}

/** Everything about a project in one file, images included. */
export async function writeProject(
  { title, config }: Project,
  dataOf: (hash: string) => Promise<string | undefined>,
): Promise<ProjectFile> {
  const assets: Record<string, string> = {};
  for (const hash of assetsOf(config)) {
    const data = await dataOf(hash);
    if (data) assets[hash] = data;
  }
  return { grooveframe: 'project', version: PROJECT_VERSION, title, config: compactConfig(config), assets };
}

export interface OpenedFile {
  readonly project: Project;
  readonly assets: Readonly<Record<string, string>>;
  /** What had to be repaired. */
  readonly issues: readonly Issue[];
}

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** Reads a project file, or a bare configuration as used on web pages. Throws a sentence that can be shown. */
export function readProject(text: string, title = 'Imported record'): OpenedFile {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    throw new Error('This file is not a Grooveframe project or configuration: it is not valid JSON.');
  }
  if (!isObject(value)) throw new Error('This file is not a Grooveframe project or configuration.');
  if (value['grooveframe'] !== 'project') {
    // Any other JSON would silently become a default record.
    const known = Object.keys(parseConfig().config);
    if (!Object.keys(value).some((key) => known.includes(key)))
      throw new Error('This file holds no Grooveframe settings.');
    const { config, issues } = parseConfig(value);
    return { project: { title, config }, assets: {}, issues };
  }
  if (typeof value['version'] === 'number' && value['version'] > PROJECT_VERSION)
    throw new Error('This project was saved by a newer version of the studio.');
  const { config, issues } = parseConfig(value['config']);
  const assets = Object.fromEntries(
    Object.entries(isObject(value['assets']) ? value['assets'] : {}).filter(
      (entry): entry is [string, string] =>
        typeof entry[1] === 'string' && entry[1].startsWith('data:image/'),
    ),
  );
  const name = typeof value['title'] === 'string' && value['title'].trim() ? value['title'].trim() : title;
  return { project: { title: name.slice(0, 120), config }, assets, issues };
}
