import { buildPackage, type GrooveframeInput, type Part, parseConfig } from '@grooveframe/core/internal';
import {
  BufferAttribute,
  BufferGeometry,
  DoubleSide,
  Mesh,
  MeshBasicMaterial,
  Raycaster,
  Vector3,
} from 'three';
import { describe, expect, it } from 'vitest';
import { stickerPatch } from '../src/scene.js';

/** The printed faces of a part, as something a ray can hit. */
function faces(part: Part): Mesh[] {
  return part.surfaces
    .filter(({ surface }) => surface.kind === 'print')
    .map(({ mesh }) => {
      const g = new BufferGeometry();
      g.setAttribute('position', new BufferAttribute(mesh.position, 3));
      g.setIndex(new BufferAttribute(mesh.index, 1));
      return new Mesh(g, new MeshBasicMaterial({ side: DoubleSide }));
    });
}

const cases: [string, GrooveframeInput][] = [
  ['a sleeve', {}],
  ['a gatefold', { packaging: { type: 'gatefold' } }],
  ['a small sleeve', { size: 7 }],
  ['a wrapped sleeve', { film: { enabled: true } }],
];

describe('a sticker lies on the board, also where the mouth bows open', () => {
  for (const [name, input] of cases)
    for (const surface of ['front', 'back'] as const)
      it(`${name}, ${surface}`, () => {
        let bowed = 0;
        for (const seed of [1, 2, 3]) {
          const { config } = parseConfig({ ...input, seed });
          const pkg = buildPackage(config);
          const part = pkg.parts.find(
            ({ id }) => id === (surface === 'front' ? pkg.frontPart : pkg.backPart),
          ) as Part;
          const solid = faces(part);
          const side = surface === 'front' ? 1 : -1;
          // The mouth is at +x in the part's own space, which is the left when seen from behind.
          const edge = part.blocks.x - 38;
          for (const [x, y, rotation] of [
            [edge, 0, 0],
            [edge, 50, 30],
            [edge, -50, -75],
            [0, 0, 10],
          ] as const) {
            const sticker = { x: side * x, y, rotation, lift: 0, surface };
            const p = stickerPatch([50, 50], sticker, seed, part.bow).getAttribute('position');
            const ray = new Raycaster();
            const angle = (rotation * Math.PI) / 180;
            ray.set(new Vector3(-part.blocks.x + 40, 0, side * 50), new Vector3(0, 0, -side));
            const flat = ray.intersectObjects(solid)[0]?.point.z as number;
            for (let i = 0; i < p.count; i++) {
              const [a, b] = [p.getX(i), p.getY(i)];
              const px = side * (sticker.x + Math.cos(angle) * a - Math.sin(angle) * b);
              const py = y + Math.sin(angle) * a + Math.cos(angle) * b;
              const away = new Vector3(px, py, side * 50);
              ray.set(away, new Vector3(0, 0, -side));
              const hit = ray.intersectObjects(solid)[0]?.point.z as number;
              const rise = side * (hit - flat);
              bowed = Math.max(bowed, rise);
              // The patch itself is placed 0.06 mm above the flat board.
              expect(Math.abs(p.getZ(i) - rise)).toBeLessThan(0.03);
            }
          }
        }
        // Without a visible bow this test would prove nothing.
        if (input.film?.enabled) expect(bowed).toBeLessThan(1e-3);
        else expect(bowed).toBeGreaterThan(0.1);
      });
});
