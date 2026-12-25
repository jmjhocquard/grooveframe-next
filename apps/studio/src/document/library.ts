/** Projects and their images, kept in the browser. */
import type { GrooveframeInput } from '@grooveframe/core';
import { compactConfig, type GrooveframeConfig, parseConfig } from '@grooveframe/core';
import { type DBSchema, type IDBPDatabase, openDB } from 'idb';
import { assetsOf, type Project } from './project.js';

interface StoredProject {
  readonly id: string;
  readonly title: string;
  readonly config: GrooveframeInput;
  /** What it started from. */
  readonly start: GrooveframeInput;
  readonly saved: number;
}

/** Bytes and not a `Blob`: WebKit refuses to store those in a temporary profile. */
interface StoredImage {
  readonly type: string;
  readonly bytes: ArrayBuffer;
}

interface Tables extends DBSchema {
  projects: { key: string; value: StoredProject; indexes: { saved: number } };
  images: { key: string; value: StoredImage };
}

export interface ProjectEntry {
  readonly id: string;
  readonly title: string;
  readonly saved: Date;
}

const hex = (bytes: ArrayBuffer) =>
  Array.from(new Uint8Array(bytes), (byte) => byte.toString(16).padStart(2, '0')).join('');

export const hashOf = async (image: Blob): Promise<string> =>
  hex(await crypto.subtle.digest('SHA-256', await image.arrayBuffer()));

export class Library {
  readonly #db: IDBPDatabase<Tables>;
  private constructor(db: IDBPDatabase<Tables>) {
    this.#db = db;
  }

  static async open(name = 'grooveframe-studio'): Promise<Library> {
    return new Library(
      await openDB<Tables>(name, 1, {
        upgrade(db) {
          db.createObjectStore('projects', { keyPath: 'id' }).createIndex('saved', 'saved');
          db.createObjectStore('images');
        },
      }),
    );
  }

  /** Stores an image under the hash of its content, so that it is there once, however often it is used. */
  async addImage(hash: string, image: Blob): Promise<void> {
    await this.#db.put('images', { type: image.type, bytes: await image.arrayBuffer() }, hash);
  }

  async image(hash: string): Promise<Blob | undefined> {
    const found = await this.#db.get('images', hash);
    return found && new Blob([found.bytes], { type: found.type });
  }

  async save(id: string, { title, config }: Project, start: GrooveframeConfig): Promise<void> {
    await this.#db.put('projects', {
      id,
      title,
      config: compactConfig(config),
      start: compactConfig(start),
      saved: Date.now(),
    });
  }

  async load(id: string): Promise<{ project: Project; start: GrooveframeConfig } | undefined> {
    const found = await this.#db.get('projects', id);
    return (
      found && {
        project: { title: found.title, config: parseConfig(found.config).config },
        start: parseConfig(found.start).config,
      }
    );
  }

  /** Newest first. */
  async list(): Promise<ProjectEntry[]> {
    const all = await this.#db.getAllFromIndex('projects', 'saved');
    return all.reverse().map(({ id, title, saved }) => ({ id, title, saved: new Date(saved) }));
  }

  async remove(id: string): Promise<void> {
    await this.#db.delete('projects', id);
  }

  /** Deletes images that no saved project uses. `keep` names those of the open one and of its undo steps. */
  async sweep(keep: Iterable<string>): Promise<number> {
    const change = this.#db.transaction(['projects', 'images'], 'readwrite');
    const used = new Set(keep);
    for (const { config } of await change.objectStore('projects').getAll())
      for (const hash of assetsOf(config)) used.add(hash);
    let count = 0;
    for (const hash of await change.objectStore('images').getAllKeys())
      if (!used.has(hash)) {
        await change.objectStore('images').delete(hash);
        count++;
      }
    await change.done;
    return count;
  }

  close(): void {
    this.#db.close();
  }
}
