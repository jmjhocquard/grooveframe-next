import { describe, expect, it } from 'vitest';
import { halfSlab, halfSlabWrap, turnToBack } from '../src/internal.js';
import { at, dot, frameErrors, triangles } from './support.js';

const options = { width: 315, height: 312, depth: 3, edgeRadius: 0.6, cornerRadius: 1 };

describe('halfSlab', () => {
  const mesh = halfSlab(options);

  it('fills exactly the requested size', () => {
    const bounds = [0, 1, 2].map((axis) => {
      const values = Array.from(mesh.position).filter((_, i) => i % 3 === axis);
      return [Math.min(...values), Math.max(...values)];
    });
    expect(bounds[0]?.[0]).toBeCloseTo(-157.5, 4);
    expect(bounds[0]?.[1]).toBeCloseTo(157.5, 4);
    expect(bounds[1]?.[1]).toBeCloseTo(156, 4);
    expect(bounds[2]?.[0]).toBeCloseTo(0, 4);
    expect(bounds[2]?.[1]).toBeCloseTo(1.5, 4);
  });

  it('has a sound frame at every vertex', () => {
    expect(frameErrors(mesh)).toBeLessThan(1e-5);
  });

  it('winds every triangle outwards and in agreement with its normals', () => {
    for (const { vertices, cross, area } of triangles(mesh)) {
      if (area < 1e-6) continue;
      const mean = vertices.map((v) => dot(cross, at(mesh.normal, v)));
      expect(Math.max(...mean)).toBeGreaterThan(0);
      expect(mean.reduce((a, b) => a + b, 0)).toBeGreaterThan(0);
    }
  });

  it('keeps distances when unfolded, away from the corners', () => {
    const across: number[] = [];
    for (let v = 0; v < mesh.position.length / 3 - 1; v++) {
      const y = mesh.uv[v * 2 + 1] as number;
      if (Math.abs(y) > 150 || y !== mesh.uv[v * 2 + 3]) continue;
      const a = at(mesh.position, v);
      const b = at(mesh.position, v + 1);
      const walked = (mesh.uv[v * 2 + 2] as number) - (mesh.uv[v * 2] as number);
      across.push(Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) / walked);
    }
    for (const ratio of across) expect(ratio).toBeCloseTo(1, 2);
    const widest = Math.max(...Array.from(mesh.uv).filter((_, i) => i % 2 === 0));
    expect(widest).toBeCloseTo(157.5 + halfSlabWrap(options), 4);
  });

  it('meets its back half on the middle plane', () => {
    const back = turnToBack(mesh);
    const rim = (data: Float32Array) => {
      const points = new Set<string>();
      for (let v = 0; v < data.length / 3; v++) {
        const [x, y, z] = at(data, v);
        if (Math.abs(z) < 1e-5) points.add(`${x.toFixed(3)},${y.toFixed(3)}`);
      }
      return points;
    };
    const normalise = (points: Set<string>) => [...points].map((p) => p.replaceAll('-0.000', '0.000')).sort();
    expect(normalise(rim(back.position))).toEqual(normalise(rim(mesh.position)));
  });

  it('refuses sizes that cannot exist', () => {
    expect(() => halfSlab({ ...options, edgeRadius: 2 })).toThrow(RangeError);
    expect(() => halfSlab({ ...options, cornerRadius: 0.1 })).toThrow(RangeError);
    expect(() => halfSlab({ ...options, width: 1 })).toThrow(RangeError);
  });
});
