import { parseConfig } from '@grooveframe/core';
import { describe, expect, it } from 'vitest';
import { defineGrooveframe } from '../src/index.js';
import { fromShorthands, merge, parseJson, resolveUrls, type Shorthand } from '../src/input.js';

const short = (attributes: Partial<Record<Shorthand, string>>) =>
  fromShorthands((name) => attributes[name] ?? null);

describe('shorthand attributes', () => {
  it('give a valid configuration without any remark', () => {
    const { config, issues } = parseConfig(
      short({
        front: 'a.png',
        back: 'b.png',
        spine: 's.png',
        label: 'l.png',
        vinyl: '#ff0000, #00ff00',
        packaging: 'gatefold',
        film: '',
        camera: 'three-quarter',
        lighting: 'window',
        background: '#ffffff',
        animation: 'turntable',
      }),
    );
    expect(issues).toEqual([]);
    expect(config.artwork.front?.src).toBe('a.png');
    expect(config.artwork.labelA?.src).toBe('l.png');
    expect(config.records[0]?.colors.map(({ color }) => color)).toEqual(['#ff0000', '#00ff00']);
    expect(config.records[0]?.pattern).toBe('splatter');
    expect(config.packaging.type).toBe('gatefold');
    expect(config.film.enabled).toBe(true);
    expect(config.camera.preset).toBe('three-quarter');
  });

  it('press one colour solid, however it is written', () => {
    expect(short({ vinyl: ' #c93a22 ' })).toEqual({ records: [{ colors: [{ color: '#c93a22' }] }] });
  });

  it('treat film="false" as off and "transparent" as no backdrop, and leave animations to the scene', () => {
    expect(short({ film: 'false' })).toEqual({ film: { enabled: false } });
    expect(short({ background: 'transparent' })).toEqual({ background: { transparent: true } });
    expect(short({ animation: 'turntable' })).toEqual({});
  });
});

describe('merge', () => {
  it('keeps what lies below, replaces lists, and changes neither input', () => {
    const base = { film: { enabled: true, gloss: 0.4 }, records: [1, 2] };
    expect(merge(base, { film: { enabled: false }, records: [3] })).toEqual({
      film: { enabled: false, gloss: 0.4 },
      records: [3],
    });
    expect(base).toEqual({ film: { enabled: true, gloss: 0.4 }, records: [1, 2] });
  });

  it('cannot be used to change the prototype of objects', () => {
    merge({}, JSON.parse('{"__proto__": {"polluted": true}}'));
    expect(({} as Record<string, unknown>)['polluted']).toBeUndefined();
  });
});

describe('resolveUrls', () => {
  it('reads addresses relative to the file that names them', () => {
    const base = 'https://cdn.example/records/one.json';
    const out = resolveUrls(
      {
        artwork: { front: { src: 'front.png' }, back: null },
        stickers: [{ src: '/s.png' }, { text: 'x' }],
        packaging: { foil: 'foil.png', type: 'box' },
        records: [{ tracks: 4 }, { artwork: { labelA: { src: 'c.png' } } }],
      },
      base,
    );
    expect(out).toEqual({
      artwork: { front: { src: 'https://cdn.example/records/front.png' }, back: null },
      stickers: [{ src: 'https://cdn.example/s.png' }, { text: 'x' }],
      packaging: { foil: 'https://cdn.example/records/foil.png', type: 'box' },
      records: [{ tracks: 4 }, { artwork: { labelA: { src: 'https://cdn.example/records/c.png' } } }],
    });
  });

  it('leaves data addresses alone', () => {
    const src = 'data:image/png;base64,AAAA';
    expect(resolveUrls({ artwork: { front: { src } } }, 'https://a.example/')).toEqual({
      artwork: { front: { src } },
    });
  });
});

describe('parseJson', () => {
  it('explains what is wrong', () => {
    expect(() => parseJson('{')).toThrow(/not valid JSON/);
    expect(() => parseJson('[]')).toThrow(/must be a JSON object/);
  });
});

it('can be imported and defined where there is no page', () => {
  expect(() => defineGrooveframe()).not.toThrow();
});
