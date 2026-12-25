import { describe, expect, it } from 'vitest';
import { artworkOf, compactConfig, configJsonSchema, idleSettings, parseConfig } from '../src/internal.js';

describe('parseConfig', () => {
  it('completes an empty configuration', () => {
    const { config, issues } = parseConfig({});
    expect(issues).toEqual([]);
    expect(config.version).toBe(1);
    expect(config.records).toHaveLength(1);
    expect(config.records[0]?.colors[0]).toEqual({ color: '#0a0a0b', opacity: 1 });
    expect(config.artwork.front).toBeNull();
  });

  it('takes the address of its own description without complaint', () => {
    const { config, issues } = parseConfig({ $schema: 'https://example.com/v1.json', size: 7 });
    expect(issues).toEqual([]);
    expect(config.size).toBe(7);
    expect(config).not.toHaveProperty('$schema');
  });

  it('repairs wrong values and names them', () => {
    const { config, issues } = parseConfig({
      size: 11,
      packaging: { type: 'tube', boardThickness: 90, colour: 'red' },
      records: [{ colors: [{ color: 'red' }, { opacity: 'half' }] }],
      film: 'yes',
    });
    expect(config.size).toBe(12);
    expect(config.packaging.boardThickness).toBe(3);
    expect(config.film.enabled).toBe(false);
    expect(issues.map((issue) => issue.path).sort()).toEqual([
      'film',
      'packaging.boardThickness',
      'packaging.colour',
      'packaging.type',
      'records[0].colors[0].color',
      'records[0].colors[1].opacity',
      'size',
    ]);
  });

  it.each([null, 3, 'nonsense', [], '{"a":', undefined, { records: [] }, { records: {} }, { version: 9 }])(
    'gives a usable configuration for %j',
    (input) => {
      const { config } = parseConfig(input);
      expect(config.records.length).toBeGreaterThan(0);
      expect(parseConfig(config).issues).toEqual([]);
    },
  );

  it('is not confused by inherited names', () => {
    const { config, issues } = parseConfig(JSON.parse('{"__proto__":{"size":7},"constructor":1}'));
    expect(config.size).toBe(12);
    expect(issues.length).toBe(2);
    expect(({} as { size?: number }).size).toBeUndefined();
  });

  it('reads JSON text and writes it back in short form', () => {
    const { config } = parseConfig('{"size":7,"film":{"enabled":true},"records":[{"pattern":"marble"}]}');
    const short = compactConfig(config);
    expect(short).toMatchObject({ version: 1, size: 7, film: { enabled: true } });
    expect(Object.keys(short).sort()).toEqual(['film', 'records', 'size', 'version']);
    expect(parseConfig(short).config).toEqual(config);
  });

  it('shortens the items of lists too, and keeps their number and order', () => {
    const { config } = parseConfig({
      records: [{ colors: [{ color: '#ff0000' }, {}] }, {}, { pose: 1, tracks: 4 }],
      stickers: [{}, { x: 10, text: 'New' }],
      pose: { yaw: 0, zoom: 1 },
      artwork: { front: {} },
    });
    const short = compactConfig(config);
    expect(short).toEqual({
      version: 1,
      records: [{ colors: [{ color: '#ff0000' }, {}] }, {}, { tracks: 4 }],
      stickers: [{}, { x: 10, text: 'New' }],
      artwork: { front: {} },
      // 0 is not "nothing": it overrides the camera preset.
      pose: { yaw: 0, zoom: 1 },
    });
    expect(parseConfig(short).config).toEqual(config);
    expect(compactConfig(parseConfig({ records: [{}] }).config)).toEqual({ version: 1 });
  });

  it('describes itself as JSON Schema', () => {
    const schema = configJsonSchema() as { properties: Record<string, { properties?: object }> };
    expect(Object.keys(schema.properties)).toContain('packaging');
    expect(JSON.stringify(schema)).not.toContain('undefined');
  });
});

describe('artwork of a record', () => {
  const { config, issues } = parseConfig({
    artwork: { labelA: { src: 'shared.png' }, labelB: { src: 'back.png' }, front: { src: 'front.png' } },
    records: [{}, { artwork: { labelA: { src: 'c.png' }, labelB: { src: '' } } }],
  });

  it('goes before the shared artwork, surface by surface', () => {
    expect(issues).toEqual([]);
    expect(artworkOf(config, 'labelA', 0)?.src).toBe('shared.png');
    expect(artworkOf(config, 'labelA', 1)?.src).toBe('c.png');
    // An empty one is blank on purpose.
    expect(artworkOf(config, 'labelB', 1)?.src).toBe('');
    expect(artworkOf(config, 'innerFront', 1)).toBeNull();
    expect(artworkOf(config, 'front')?.src).toBe('front.png');
  });

  it('survives the short form, and leaves no trace where there is none', () => {
    const short = compactConfig(config);
    expect(parseConfig(short).config).toEqual(config);
    expect(JSON.stringify(compactConfig(parseConfig({ records: [{}, {}] }).config))).not.toContain('artwork');
  });

  it('has no surfaces of the package', () => {
    const { issues } = parseConfig({ records: [{ artwork: { front: { src: 'x.png' } } }] });
    expect(issues.map(({ path }) => path)).toEqual(['records[0].artwork.front']);
  });
});

describe('counted things', () => {
  it('are whole numbers, and record 0 is a choice of its own', () => {
    const { config, issues } = parseConfig({ seed: 2.6, records: [{ tracks: 3.2 }, {}], pose: { only: 0 } });
    expect(config.seed).toBe(3);
    expect(config.records[0]?.tracks).toBe(3);
    expect(config.pose.only).toBe(0);
    expect(issues.map(({ path }) => path)).toEqual(['seed', 'records[0].tracks']);
    // 0 is not the same as nothing, so the short form must keep it.
    expect(compactConfig(config).pose).toEqual({ only: 0 });
    expect(parseConfig({}).config.pose.only).toBeNull();
  });
});

describe('settings that do nothing', () => {
  const idle = (input: object) => idleSettings(parseConfig(input).config);
  it('are named', () => {
    expect(idle({ lighting: { preset: 'custom' } })[0]).toMatch(/no softboxes/);
    expect(idle({ packaging: { type: 'none' }, film: { enabled: true } })[0]).toMatch(/film.enabled/);
    expect(idle({ records: [{}, { largeHole: true }] })[0]).toMatch(/^records\[1\]\.largeHole/);
    expect(idle({ records: [{ pattern: 'picture' }] })[0]).toMatch(/discA/);
  });
  it('are not claimed where they work, or where they are only left over', () => {
    expect(idle({})).toEqual([]);
    expect(idle({ size: 7, records: [{ largeHole: true }] })).toEqual([]);
    expect(idle({ records: [{ pattern: 'picture' }], artwork: { discB: { src: 'b.png' } } })).toEqual([]);
    expect(idle({ lighting: { softboxes: [{}] }, artwork: { discA: { src: 'a.png' } } })).toEqual([]);
  });
});
