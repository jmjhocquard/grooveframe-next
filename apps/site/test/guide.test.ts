/** The guide must not promise what the packages do not hold. */
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import * as core from '@grooveframe/core';
import * as exporting from '@grooveframe/export';
import * as presets from '@grooveframe/presets';
import * as react from '@grooveframe/react';
import * as renderer from '@grooveframe/renderer';
import * as viewer from '@grooveframe/viewer';
import * as embed from '@grooveframe/viewer/embed';
import { describe, expect, it } from 'vitest';
import { GALLERY } from '../gallery.ts';
import { GUIDE } from '../site.ts';
import { FACES, faceSizes } from '../sizes.ts';

const folder = join(import.meta.dirname, '../content');
const read = (file: string) => readFileSync(join(folder, `${file}.md`), 'utf8');
const pages = GUIDE.flatMap(({ pages }) => pages.map(({ file }) => file));

describe('the guide', () => {
  it('has every page of its contents', () => {
    expect(pages.filter((file) => !existsSync(join(folder, `${file}.md`)))).toEqual([]);
  });

  it('names every public export', () => {
    const text = read('javascript');
    for (const module of [core, viewer, embed, react, exporting, presets, renderer])
      expect(Object.keys(module).filter((name) => !text.includes(`\`${name}`))).toEqual([]);
  });

  it('shows configurations that the format accepts without a word', () => {
    let count = 0;
    for (const file of pages)
      for (const [, json = ''] of read(file).matchAll(/```json\n([\s\S]*?)```/g)) {
        expect(core.parseConfig(json).issues, `${file}: ${json}`).toEqual([]);
        count++;
      }
    expect(count).toBeGreaterThan(8);
  });

  it('links to pages that exist', () => {
    for (const file of pages)
      for (const [, to] of read(file).matchAll(/\]\((\w+)\.html\)/g)) expect(pages, file).toContain(to);
  });

  it('knows every attribute and event of the element', () => {
    const text = read('element');
    const { observedAttributes } = viewer.GrooveframeElement;
    expect([...observedAttributes, 'loading'].filter((name) => !text.includes(`\`${name}\``))).toEqual([]);
  });

  it('has a picture for every pattern, finish, light and view, of a scene the format accepts', () => {
    const { properties } = core.configJsonSchema() as unknown as { properties: Record<string, never> };
    const text = JSON.stringify(properties);
    const listed = (group: keyof typeof GALLERY) => GALLERY[group].map(({ name }) => name as string);
    for (const [group, extra] of [
      ['patterns', []],
      ['finishes', []],
      ['lights', ['custom']],
      ['views', []],
    ] as const) {
      const choices = [...text.matchAll(/"enum":(\[[^\]]*\])/g)].map(
        ([, list = '']) => JSON.parse(list) as string[],
      );
      const wanted = [...listed(group), ...extra].sort();
      expect(
        choices.map((list) => [...list].sort()),
        group,
      ).toContainEqual(wanted);
      expect(read('scene')).toContain(`::gallery ${group}`);
    }
    const all = Object.values(GALLERY).flat();
    expect(new Set(all.map(({ name }) => name)).size).toBe(all.length);
    for (const { name, preset, config } of all) {
      expect(
        presets.PRESETS.map(({ id }) => id),
        name,
      ).toContain(preset);
      expect(core.parseConfig(config).issues, name).toEqual([]);
    }
  });

  it('gives the size of every face, each measured on a package that has it', () => {
    expect(new Set(FACES.map(({ slot }) => slot))).toEqual(new Set(core.ARTWORK_SLOTS));
    const sizes = faceSizes(12);
    const of = (about: string) => sizes[FACES.findIndex((face) => face.about === about)];
    expect(of('Front')).toBe('315 × 312');
    expect(of('Spine, read from the side with the front to the right')).toBe('312 × 3.5');
    expect(of('Spine of a gatefold')).toBe('312 × 6');
    expect(of('Gatefold, inside left')).toBe('317.6 × 312');
  });
});
