import { ARTWORK_SLOTS, buildPackage, parseConfig } from '@grooveframe/core/internal';
import { describe, expect, it } from 'vitest';
import { elementCode, fileNames, frameCode, publicConfig } from '../src/document/embed.js';
import { followed, moved, ruleOf, valueAt, without, withValue } from '../src/document/paths.js';
import { assetName } from '../src/document/project.js';
import { resetPart } from '../src/document/reset.js';
import {
  artOf,
  artPath,
  FACE_NAMES,
  facesOf,
  isOwn,
  lookAt,
  nameOf,
  type Selection,
  valid,
  withArt,
  withArtFor,
  withRecords,
} from '../src/document/selection.js';
import { freePlace, isChanged, newSticker, startValue } from '../src/document/start.js';

const { config } = parseConfig({
  packaging: { type: 'gatefold' },
  records: [{}, { pattern: 'picture' }],
  stickers: [{ name: 'Hype', surface: 'back' }],
});

describe('single values', () => {
  it('have the rules of the format, in lists and behind optional parts', () => {
    expect(ruleOf('records.3.pattern').enum).toContain('splatter');
    expect(ruleOf('artwork.front.zoom')).toMatchObject({ type: 'number', default: 1 });
    expect(ruleOf('pose.yaw').maximum).toBeGreaterThan(0);
    expect(() => ruleOf('packaging.colour')).toThrow('packaging.colour');
  });

  it('are changed in a copy that shares everything beside them', () => {
    const next = withValue(config, 'records.1.scale', 2);
    expect(valueAt(next, 'records.1.scale')).toBe(2);
    expect(valueAt(config, 'records.1.scale')).not.toBe(2);
    expect(next.records[0]).toBe(config.records[0]);
    expect(next.packaging).toBe(config.packaging);
    expect(Array.isArray(next.records)).toBe(true);
    expect(parseConfig(next).issues).toEqual([]);
  });

  it('can be read where a part is missing', () => {
    expect(valueAt(config, 'artwork.front.zoom')).toBeUndefined();
  });

  it('of a list move without getting lost', () => {
    expect(moved(['a', 'b', 'c'], 0, 2)).toEqual(['b', 'c', 'a']);
    expect(moved(['a', 'b', 'c'], 2, -4)).toEqual(['c', 'a', 'b']);
    expect(moved(['a'], 3, 0)).toEqual(['a']);
    expect(without(['a', 'b'], 0)).toEqual(['b']);
  });
});

describe('selections', () => {
  it('name every surface that can be printed', () => {
    expect(Object.keys(FACE_NAMES).sort()).toEqual([...ARTWORK_SLOTS].sort());
  });

  it('offer the faces of the package and no others', () => {
    expect(facesOf(config)).toContain('insideLeft');
    // Only the second record is a picture disc.
    expect(facesOf(config)).toContain('discA:1');
    expect(facesOf(config)).not.toContain('discA');
    const bare = parseConfig({ packaging: { type: 'none' }, inner: { type: 'none' } }).config;
    expect(facesOf(bare)).toEqual(['labelA', 'labelB']);
  });

  it('that no longer exist lead to something that does', () => {
    expect(valid('record:3', config)).toBe('record:0');
    expect(valid('sticker:1', config)).toBe('stickers');
    expect(valid('sticker:0', config)).toBe('sticker:0');
    expect(valid('face:insideLeft', parseConfig({}).config)).toBe('record:0');
    expect(valid('face:labelA:1', config)).toBe('face:labelA:1');
    expect(valid('face:labelA:1', parseConfig({ artwork: { labelA: { src: 'a.png' } } }).config)).toBe(
      'record:0',
    );
  });

  it('have a name a person would use', () => {
    expect(nameOf('record:1', config)).toBe('Record 2');
    expect(nameOf('record:0', parseConfig({}).config)).toBe('Record');
    expect(nameOf('sticker:0', config)).toBe('Hype');
    expect(nameOf('sleeve', config)).toBe('Package');
    // The sides of an album run on from record to record.
    expect(nameOf('face:labelB', config)).toBe('Label B');
    expect(nameOf('face:labelA:1', config)).toBe('Label C');
    expect(nameOf('face:discB:1', config)).toBe('Disc, side D');
    expect(nameOf('face:innerFront:1', config)).toBe('Inner sleeve 2, front');
    expect(nameOf('face:innerFront', parseConfig({}).config)).toBe(FACE_NAMES.innerFront);
  });

  it('bring the record they are about out alone', () => {
    expect(lookAt('face:labelB:1', config)?.pose).toMatchObject({ only: 1, record: 1, yaw: 180 });
    expect(lookAt('face:innerFront:1', config)?.pose).toMatchObject({ only: 1, record: 0 });
    expect(lookAt('record:0', config)?.pose).toMatchObject({ only: 0 });
    expect(lookAt('record:0', parseConfig({}).config)?.pose?.only).toBeUndefined();
  });

  it('show their part in a view that the engine can build, for every kind of package', () => {
    for (const type of ['sleeve', 'gatefold', 'box', 'none'] as const) {
      const own = parseConfig({ ...config, packaging: { type } } as object).config;
      const all: Selection[] = [
        ...facesOf(own).map((slot) => `face:${slot}` as const),
        'record:1',
        'inner',
        'stickers',
        'sticker:0',
      ];
      for (const selection of all) {
        const look = lookAt(selection, own);
        expect(look, selection).toBeDefined();
        const { config: shown, issues } = parseConfig({ ...own, camera: look?.camera, pose: look?.pose });
        expect(issues, `${type} ${selection}`).toEqual([]);
        expect(() => buildPackage(shown)).not.toThrow();
      }
    }
    for (const area of ['light', 'view', 'motion', 'export'] as const)
      expect(lookAt(area, config)).toBeUndefined();
  });

  it('look into a package only when they are asked to, and only into one that opens', () => {
    const typed = (type: 'sleeve' | 'gatefold' | 'box' | 'none') =>
      parseConfig({ packaging: { type } }).config;
    expect(lookAt('sleeve', typed('gatefold'))).toBeUndefined();
    expect(lookAt('sleeve', typed('gatefold'), true)?.camera.preset).toBe('open-gatefold');
    expect(lookAt('sleeve', typed('box'), true)?.pose.open).toBe(1);
    expect(lookAt('sleeve', typed('sleeve'), true)).toBeUndefined();
    expect(lookAt('sleeve', typed('none'), true)).toBeUndefined();
  });
});

describe('artwork of one record', () => {
  const art = (src: string) => parseConfig({ artwork: { front: { src } } }).config.artwork.front;

  it('is the shared one until the record has its own', () => {
    const shared = withArt(config, 'labelA:1', art('all.png'));
    expect(shared.artwork.labelA?.src).toBe('all.png');
    expect(artPath(shared, 'labelA:1')).toBe('artwork.labelA');
    expect(isOwn(shared, 'labelA:1')).toBe(false);

    const own = withValue(shared, 'records.1.artwork.labelA', art('c.png'));
    expect(isOwn(own, 'labelA:1')).toBe(true);
    expect(artPath(own, 'labelA:1')).toBe('records.1.artwork.labelA');
    expect([artOf(own, 'labelA')?.src, artOf(own, 'labelA:1')?.src]).toEqual(['all.png', 'c.png']);
    const changed = withArt(own, 'labelA:1', art('d.png'));
    expect([artOf(changed, 'labelA')?.src, artOf(changed, 'labelA:1')?.src]).toEqual(['all.png', 'd.png']);
    expect(parseConfig(changed).issues).toEqual([]);
  });

  it('stays when the record or the face is reset', () => {
    const own = parseConfig({
      records: [{}, { scale: 3, artwork: { labelB: { src: 'd.png', zoom: 2 } } }],
    }).config;
    expect(resetPart(own, 'record:1').records[1]).toMatchObject({
      scale: 1,
      artwork: { labelB: { src: 'd.png' } },
    });
    const face = resetPart(own, 'face:labelB:1');
    expect(face.records[1]?.artwork.labelB).toMatchObject({ src: 'd.png', zoom: 1 });
    expect(face.artwork.labelB).toBeNull();
  });
});

describe('copying artwork to a face of an album', () => {
  const art = (src: string) => ({ src });
  const album = parseConfig({
    records: [{}, {}],
    artwork: { front: art('cover.png'), labelA: art('shared.png') },
  }).config;
  it('changes the face of that name and no other', () => {
    const next = withArtFor(album, 'labelA:1', artOf(album, 'front'));
    expect(artOf(next, 'labelA:1')?.src).toBe('cover.png');
    expect(artOf(next, 'labelA')?.src).toBe('shared.png');
    // Without an image it stays blank, and does not fall back to the shared one.
    expect(artOf(withArtFor(album, 'labelA:1', null), 'labelA:1')?.src).toBe('');
  });
  it('uses the shared artwork where there is only one record', () => {
    const single = parseConfig({ artwork: { front: art('cover.png') } }).config;
    const next = withArtFor(single, 'labelA', artOf(single, 'front'));
    expect(next.artwork.labelA?.src).toBe('cover.png');
    expect(next.records).toEqual(single.records);
  });
});

describe('the records of an album', () => {
  const album = parseConfig({
    records: [{ tracks: 1 }, { tracks: 2 }, { tracks: 3 }],
    pose: { only: 1 },
  }).config;
  const tracks = (order: readonly number[]) => withRecords(album, order).records.map((each) => each.tracks);
  const only = (order: readonly number[]) => withRecords(album, order).pose.only;
  it('move, and the one that comes out alone stays the same record', () => {
    expect([tracks([1, 0, 2]), only([1, 0, 2])]).toEqual([[2, 1, 3], 0]);
    expect([tracks([1, 2]), only([1, 2])]).toEqual([[2, 3], 0]);
    expect([tracks([0, 1, 2, 1]), only([0, 1, 2, 1])]).toEqual([[1, 2, 3, 2], 1]);
  });
  it('come out together again when that one is removed', () => {
    expect(only([0, 2])).toBeNull();
  });
});

describe('resetting a part', () => {
  it('brings back its defaults and touches nothing else', () => {
    const changed = parseConfig({
      packaging: { type: 'box', finish: 'linen' },
      records: [{ scale: 2 }, { scale: 3 }],
      artwork: { front: { src: 'a.png', zoom: 3, x: 0.2 } },
      film: { enabled: true, gloss: 0.1 },
    }).config;
    const sleeve = resetPart(changed, 'sleeve');
    expect(sleeve.packaging).toMatchObject({ type: 'box', finish: parseConfig({}).config.packaging.finish });
    expect(sleeve.records).toBe(changed.records);
    expect(resetPart(changed, 'record:1').records.map(({ scale }) => scale)).toEqual([2, 1]);
    expect(resetPart(changed, 'face:front').artwork.front).toMatchObject({ src: 'a.png', zoom: 1, x: 0 });
    expect(resetPart(changed, 'film').film.enabled).toBe(true);
  });

  it('is the same document where there is nothing to reset', () => {
    const { config: plain } = parseConfig({});
    for (const part of [
      'sleeve',
      'inner',
      'film',
      'light',
      'view',
      'record:0',
      'face:front',
      'motion',
    ] as const)
      expect(resetPart(plain, part), part).toBe(plain);
  });
});

describe('what a project started from', () => {
  const start = parseConfig({
    packaging: { finish: 'linen', foil: 'old.png' },
    records: [{ pattern: 'splatter', amount: 0.55 }],
    artwork: { front: { src: 'a.png', zoom: 2 } },
    camera: { preset: 'rear' },
  }).config;

  it('counts as unchanged, however far it is from the defaults', () => {
    for (const path of ['packaging.finish', 'records.0.amount', 'artwork.front.zoom', 'camera.preset'])
      expect(isChanged(start, start, path), path).toBe(false);
    const now = withValue(start, 'records.0.amount', 0.8);
    expect(isChanged(now, start, 'records.0.amount')).toBe(true);
    expect(startValue(now, start, 'records.0.amount')).toBe(0.55);
  });

  it('is the default for what was added later, and for another image', () => {
    const added = { ...start, records: [...start.records, ...parseConfig({ records: [{}] }).config.records] };
    expect(startValue(added, start, 'records.1.amount')).toBe(ruleOf('records.1.amount').default);
    const stuck = { ...start, stickers: [newSticker(0, false)] };
    for (const key of ['name', 'text', 'x', 'width'])
      expect(isChanged(stuck, start, `stickers.0.${key}`), key).toBe(false);
    const other = withArt(start, 'front', { ...(artOf(start, 'front') as object), src: 'b.png' } as never);
    expect(startValue(other, start, 'artwork.front.zoom')).toBe(1);
  });

  it('has nothing to say about the clips of a movement', () => {
    const moving = parseConfig({
      animation: { duration: 4, clips: [{ target: 'yaw', from: 10, to: 90, duration: 2 }] },
    }).config;
    expect(isChanged(moving, start, 'animation.clips.0.to')).toBe(false);
    expect(isChanged(moving, start, 'animation.duration')).toBe(true);
  });

  it('is where resetting a part leads, and images stay', () => {
    const changed = withValue(
      withValue(withValue(start, 'packaging.finish', 'matte'), 'packaging.foil', 'new.png'),
      'artwork.front.zoom',
      3,
    );
    expect(resetPart(changed, 'sleeve', start).packaging).toMatchObject({ finish: 'linen', foil: 'new.png' });
    expect(resetPart(changed, 'face:front', start).artwork.front?.zoom).toBe(2);
    expect(resetPart(start, 'record:0', start)).toBe(start);
    expect(resetPart(start, 'view', start)).toBe(start);
  });
});

describe('an image that takes its time', () => {
  const { config } = parseConfig({
    stickers: [{ text: 'a' }, { text: 'b' }, { text: 'c' }],
    records: [{}, {}],
  });
  const with_ = (...stickers: readonly unknown[]) => ({ ...config, stickers }) as typeof config;
  const [a, b, c] = config.stickers;

  it('follows its sticker to another place', () => {
    expect(followed('stickers.1.src', config, with_(b, c))).toBe('stickers.0.src');
    expect(followed('stickers.1.src', config, with_(a, c, b))).toBe('stickers.2.src');
    expect(followed('stickers.1.src', config, with_(a, { ...b, x: 5 }, c))).toBe('stickers.1.src');
  });

  it('goes nowhere when its sticker or record is gone', () => {
    expect(followed('stickers.1.src', config, with_(a, c))).toBeUndefined();
    expect(followed('stickers.2.src', config, with_(a, b))).toBeUndefined();
    expect(followed('stickers.1.src', config, with_(a, c, { text: 'd' }))).toBeUndefined();
    const one = { ...config, records: config.records.slice(1) };
    expect(followed('records.0.artwork.labelA', config, one)).toBeUndefined();
    expect(followed('records.1.artwork.labelA', config, one)).toBe('records.0.artwork.labelA');
  });

  it('keeps to places that cannot move', () => {
    expect(followed('artwork.front', config, with_())).toBe('artwork.front');
  });
});

describe('code for a web page', () => {
  const input = {
    artwork: { front: { src: assetName('aa') }, labelA: { src: assetName('aa') } },
    packaging: { foil: assetName('bb') },
    records: [{}, { artwork: { labelA: { src: assetName('dd') } } }],
    stickers: [{ src: assetName('cc'), text: '</script><script>alert(1)</script>' }],
  };
  const types: Record<string, string> = { aa: 'image/jpeg', bb: 'image/svg+xml' };
  const names = fileNames(input, (hash) => ({ type: types[hash] }) as never);

  it('gives every image one readable file name', () => {
    expect([...names]).toEqual([
      ['aa', 'front.jpg'],
      ['bb', 'foil.svg'],
      ['dd', 'record-2-label-a.png'],
      ['cc', 'sticker-1.png'],
    ]);
  });

  it('points at the files, wherever the folder is', () => {
    const shown = publicConfig(input, 'https://example.com/art', names);
    expect(shown.artwork?.front?.src).toBe('https://example.com/art/front.jpg');
    expect(shown.packaging?.foil).toBe('https://example.com/art/foil.svg');
    expect(JSON.stringify(shown)).not.toContain('asset:');
    expect(publicConfig(input, 'art/', names).artwork?.labelA?.src).toBe('art/front.jpg');
  });

  it('cannot be broken out of by text or names', () => {
    const code = elementCode(publicConfig(input, 'art', names), 'A "loud" <record>', 'a"b.js');
    expect(code.match(/<\/script>/g)).toHaveLength(2);
    expect(code).toContain('alt="A &quot;loud&quot; &lt;record&gt;"');
    expect(code).toContain('src="a&quot;b.js"');
    const json = /<script type="application\/json">([\s\S]*?)<\/script>/.exec(code)?.[1] ?? '';
    expect(JSON.parse(json).stickers[0].text).toBe(input.stickers[0]?.text);
    expect(frameCode('https://e.com/?a=1&b=2', 'x" onload="y')).toContain('title="x&quot; onload=&quot;y"');
  });
});

it('a sticker that is added or copied never lies on another one', () => {
  const stickers = [newSticker(0, false)];
  for (const step of [55, 55, 12, 12]) {
    const last = stickers[0] as (typeof stickers)[number];
    stickers.push({ ...last, ...freePlace(stickers, last, step) });
  }
  const places = stickers.map(({ x, y }) => `${x} ${y}`);
  expect(new Set(places).size).toBe(stickers.length);
  expect(places.slice(0, 3)).toEqual(['90 90', '35 90', '-20 90']);
  // Another face has room of its own.
  expect(freePlace(stickers, { x: 90, y: 90, surface: 'back' }, 55)).toEqual({ x: 90, y: 90 });
});
