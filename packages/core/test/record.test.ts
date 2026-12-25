import { describe, expect, it } from 'vitest';
import {
  grooveMap,
  type RecordOptions,
  recordDimensions,
  recordMeshes,
  recordProfile,
} from '../src/internal.js';
import { at, dot, frameErrors, triangles } from './support.js';

const kinds: RecordOptions[] = [
  { size: 7 },
  { size: 7, largeHole: true },
  { size: 10 },
  { size: 12 },
  { size: 12, weight: 'heavy' },
];

describe.each(kinds)('record %o', (options) => {
  const d = recordDimensions(options);

  it('orders its rings from the hole to the rim', () => {
    const rings = [d.hole, d.label, d.raised, d.lockedGroove, d.lastGroove, d.firstGroove, d.radius];
    expect(rings).toEqual([...rings].sort((a, b) => a - b));
    expect(new Set(rings).size).toBe(rings.length);
  });

  it('has a profile that runs outwards and never thickens past the label', () => {
    const profile = recordProfile(d);
    for (let i = 1; i < profile.length; i++) {
      expect((profile[i] as number[])[0]).toBeGreaterThanOrEqual((profile[i - 1] as number[])[0] as number);
      expect((profile[i] as number[])[1]).toBeLessThanOrEqual(d.labelThickness / 2 + 1e-9);
      expect((profile[i] as number[])[1]).toBeGreaterThanOrEqual(0);
    }
  });

  it('keeps the vinyl well away from the label that hides it, and level with it where it shows', () => {
    const top = d.labelThickness / 2;
    const profile = recordProfile(d);
    const height = (r: number) => {
      const i = profile.findIndex(([end]) => end > r);
      const [[r0, z0], [r1, z1]] = [profile[i - 1], profile[i]] as [[number, number], [number, number]];
      return z0 + ((z1 - z0) * (r - r0)) / (r1 - r0);
    };
    for (let r = d.hole + 1; r < d.label - 1; r += 0.5) expect(top - height(r)).toBeGreaterThan(0.3);
    for (const r of [d.hole + 0.2, d.label - 0.1, d.label + 0.1]) expect(height(r)).toBeCloseTo(top, 6);
  });

  it('builds sound meshes that face outwards', () => {
    for (const mesh of Object.values(recordMeshes(options, 48))) {
      expect(frameErrors(mesh)).toBeLessThan(1e-4);
      for (const { vertices, cross, area } of triangles(mesh)) {
        if (area < 1e-7) continue;
        const sum = vertices.reduce((total, v) => total + dot(cross, at(mesh.normal, v)), 0);
        expect(sum).toBeGreaterThan(0);
      }
    }
  });

  it('keeps wide flat faces flat: a small step beside them does not bend their light', () => {
    for (const mesh of Object.values(recordMeshes(options, 48))) {
      let wide = 0;
      for (const { vertices } of triangles(mesh)) {
        const places = vertices.map((v) => at(mesh.position, v));
        const radii = places.map((p) => Math.hypot(p[0], p[1]));
        const level = Math.max(...places.map((p) => p[2])) - Math.min(...places.map((p) => p[2])) < 1e-6;
        if (!level || Math.max(...radii) - Math.min(...radii) < 10) continue;
        wide++;
        // Within a tenth of a degree
        for (const v of vertices) expect(at(mesh.normal, v)[2]).toBeGreaterThan(Math.cos(Math.PI / 1800));
      }
      expect(wide).toBeGreaterThan(0);
    }
  });

  it('lays out grooves inside the playing area', () => {
    const map = grooveMap(options, 9);
    for (const [outer, inner] of map.tracks) {
      expect(outer).toBeLessThanOrEqual(d.firstGroove + 1e-9);
      expect(inner).toBeGreaterThanOrEqual(d.lastGroove);
      expect(outer).toBeGreaterThan(inner);
    }
    expect(map.data.every(Number.isFinite)).toBe(true);
    const turns = Array.from({ length: map.steps }, (_, i) => map.data[i * 4] as number);
    for (let i = 1; i < turns.length; i++) expect(turns[i - 1]).toBeGreaterThanOrEqual(turns[i] as number);
  });
});

describe('grooveMap', () => {
  it('has a plausible number of turns for a long-playing side', () => {
    // 33 1/3 turns a minute: 15 to 30 minutes is 500 to 1000 turns.
    const turns = grooveMap({ size: 12 }, 2).data[0] as number;
    expect(turns).toBeGreaterThan(500);
    expect(turns).toBeLessThan(1000);
  });

  it('honours a requested number of tracks and repeats for a seed', () => {
    expect(grooveMap({ size: 12 }, 2, 7).tracks).toHaveLength(7);
    expect(grooveMap({ size: 12 }, 2)).toEqual(grooveMap({ size: 12 }, 2));
  });
});

describe('spacing of the grooves', () => {
  it('varies from turn to turn around the spacing that the loudness asks for', () => {
    for (const seed of [1, 2, 3]) {
      const map = grooveMap({ size: 12 }, seed);
      const ratios: number[] = [];
      for (let i = 0; i < map.steps; i++) {
        const [, share, loud, pitch] = map.data.slice(i * 4, i * 4 + 4) as unknown as [
          number,
          number,
          number,
          number,
        ];
        if (loud === 0 || pitch > 0.5) continue;
        ratios.push(pitch / (0.085 + 0.055 * loud));
        // Walls never run into each other.
        expect(share).toBeLessThan(0.97);
      }
      const mean = ratios.reduce((sum, ratio) => sum + ratio, 0) / ratios.length;
      expect(mean).toBeGreaterThan(0.95);
      expect(mean).toBeLessThan(1.05);
      expect(Math.max(...ratios) - Math.min(...ratios)).toBeGreaterThan(0.2);
    }
  });
});
