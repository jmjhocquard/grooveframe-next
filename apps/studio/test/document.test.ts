import { parseConfig } from '@grooveframe/core';
import { describe, expect, it } from 'vitest';
import { change, endGesture, redo, startHistory, undo } from '../src/document/history.js';
import {
  assetName,
  assetsOf,
  hostsOf,
  newProject,
  readProject,
  withAddresses,
  writeProject,
} from '../src/document/project.js';

const project = newProject('Test', {
  artwork: { front: { src: assetName('aa') }, back: { src: 'https://example.com/back.jpg' } },
  packaging: { foil: assetName('bb') },
  stickers: [{ src: assetName('aa'), text: 'asset:not-an-image' }],
});

describe('images of a project', () => {
  it('are found wherever they are used, each once, and never in ordinary text', () => {
    expect(assetsOf(project.config).sort()).toEqual(['aa', 'bb']);
  });

  it('tell which servers they come from, however the address is written', () => {
    expect(hostsOf(project.config)).toEqual(['example.com']);
    const front = (src: string) => ({ artwork: { front: { src } } });
    expect(hostsOf(front('//cdn.example/a.png'))).toEqual(['cdn.example']);
    expect(hostsOf(front('HTTPS:cdn.example/a.png'))).toEqual(['cdn.example']);
    expect(hostsOf(front('artwork/a.png'))).toEqual([]);
    expect(hostsOf(front('data:image/png;base64,AA'))).toEqual([]);
  });

  it('get addresses, and one that is missing leaves the rest in place', () => {
    const shown = withAddresses(project.config, (hash) => (hash === 'aa' ? 'blob:x' : undefined));
    expect(shown.artwork?.front?.src).toBe('blob:x');
    expect(shown.artwork?.back?.src).toBe('https://example.com/back.jpg');
    expect(shown.packaging?.foil).toBe('');
    expect(shown.stickers?.[0]?.text).toBe('asset:not-an-image');
    expect(parseConfig(shown).issues).toEqual([]);
  });
});

describe('project files', () => {
  it('come back as they were written', async () => {
    const file = await writeProject(project, async (hash) => `data:image/png;base64,${hash}`);
    const { project: read, assets, issues } = readProject(JSON.stringify(file));
    expect(read).toEqual(project);
    expect(assets).toEqual({ aa: 'data:image/png;base64,aa', bb: 'data:image/png;base64,bb' });
    expect(issues).toEqual([]);
  });

  it('may be a bare configuration, repaired where needed', () => {
    const { project: read, issues } = readProject('{"size":7,"film":{"tension":9}}');
    expect(read.config.size).toBe(7);
    expect(read.config.film.tension).toBe(1);
    expect(issues).toHaveLength(1);
  });

  it('are refused in words when they are something else', () => {
    expect(() => readProject('nonsense')).toThrow(/not valid JSON/);
    expect(() => readProject('[1]')).toThrow(/not a Grooveframe/);
    expect(() => readProject('{"name":"left-pad"}')).toThrow(/no Grooveframe settings/);
    expect(() => readProject('{"grooveframe":"project","version":99}')).toThrow(/newer version/);
  });

  it('cannot bring in anything but images', () => {
    const { assets } = readProject('{"grooveframe":"project","assets":{"a":"javascript:1","b":4}}');
    expect(assets).toEqual({});
  });
});

describe('undo', () => {
  it('takes back one gesture at a time and forgets the future after a new change', () => {
    let history = startHistory(0);
    for (const value of [1, 2, 3]) history = change(history, value, 'tension');
    history = change(endGesture(history), 4, 'tension');
    history = change(history, 5);
    expect(history.past).toEqual([0, 3, 4]);
    history = undo(undo(history));
    expect(history.present).toBe(3);
    expect(redo(history).present).toBe(4);
    expect(redo(change(history, 9)).present).toBe(9);
    expect(undo(startHistory(1)).present).toBe(1);
  });

  it('does not count a change that changes nothing', () => {
    const history = startHistory('a');
    expect(change(history, 'a')).toBe(history);
  });
});
