import { describe, expect, it } from 'vitest';
import {
  basePose,
  buildPackage,
  cameraPosition,
  frame,
  type GrooveframeInput,
  type MeshData,
  outline,
  type Part,
  type Placement,
  type Pose,
  parseConfig,
  placeParts,
  poseAt,
  possiblePose,
  surfaceDepth,
  turnPoint,
} from '../src/internal.js';

const scenes: Record<string, GrooveframeInput> = {
  single: {},
  'single without inner sleeve': { inner: { type: 'none' } },
  'single, two heavy records': { records: [{ weight: 'heavy' }, { weight: 'heavy' }] },
  '7 inch single': { size: 7, records: [{ largeHole: true }] },
  '10 inch gatefold': { size: 10, packaging: { type: 'gatefold' }, records: [{}, {}] },
  gatefold: { packaging: { type: 'gatefold' }, records: [{}, {}] },
  'gatefold with one record': { packaging: { type: 'gatefold' } },
  box: { packaging: { type: 'box' }, records: [{}, {}, {}] },
  none: { packaging: { type: 'none' } },
};
const still: Pose = {
  yaw: 0,
  pitch: 0,
  spin: 0,
  only: null,
  record: 0,
  inner: 0,
  open: 0,
  explode: 0,
  zoom: 1,
  panX: 0,
  panY: 0,
};
const setup = (input: GrooveframeInput) => {
  const { config } = parseConfig(input);
  return { config, pkg: buildPackage(config) };
};

/** Largest disagreement between triangle winding and stored normals, and the worst tangent. */
function checkMesh({ position: p, normal: n, tangent: t, index }: MeshData) {
  expect(p.every(Number.isFinite)).toBe(true);
  let [longest, leaning] = [0, 0];
  let flipped = 0;
  for (let i = 0; i < index.length; i += 3) {
    const [a, b, c] = [0, 1, 2].map((k) => (index[i + k] as number) * 3) as [number, number, number];
    const at = (v: number, k: number) => p[v + k] as number;
    const u = [0, 1, 2].map((k) => at(b, k) - at(a, k)) as [number, number, number];
    const w = [0, 1, 2].map((k) => at(c, k) - at(a, k)) as [number, number, number];
    const cross = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]] as const;
    if (Math.hypot(...cross) < 1e-7) continue;
    const dot = [a, b, c].reduce(
      (sum, v) =>
        sum + cross[0] * (n[v] as number) + cross[1] * (n[v + 1] as number) + cross[2] * (n[v + 2] as number),
      0,
    );
    if (dot <= 0) flipped++;
  }
  expect(flipped).toBe(0);
  for (let v = 0; v < n.length / 3; v++) {
    const length = Math.hypot(n[v * 3] as number, n[v * 3 + 1] as number, n[v * 3 + 2] as number);
    longest = Math.max(longest, Math.abs(length - 1));
    const lean = [0, 1, 2].reduce((sum, k) => sum + (n[v * 3 + k] as number) * (t[v * 4 + k] as number), 0);
    leaning = Math.max(leaning, Math.abs(lean));
  }
  expect(longest).toBeLessThan(1e-3);
  expect(leaning).toBeLessThan(0.15);
}

describe.each(Object.entries(scenes))('%s', (_, input) => {
  const { config, pkg } = setup(input);

  it('has closed-looking meshes: winding, normals and tangents agree', () => {
    for (const part of pkg.parts) for (const { mesh } of part.surfaces) checkMesh(mesh);
  });

  it('keeps contents inside their pocket when closed', () => {
    const placed = placeParts(pkg, config, still);
    const discs = pkg.parts
      .filter((part) => part.blocks.round)
      .map((part) => placed.get(part.id) as Placement);
    for (const disc of discs)
      expect(Math.abs(disc.z)).toBeLessThan(config.packaging.type === 'none' ? 20 : pkg.depth / 2);
    const zs = discs.map((disc) => disc.z).sort((a, b) => a - b);
    for (let i = 1; i < zs.length; i++)
      expect((zs[i] as number) - (zs[i - 1] as number)).toBeGreaterThan(1.9);
  });

  it('is framed completely at every camera angle and shape of picture', () => {
    for (const aspect of [0.5, 1, 2.2]) {
      for (const pose of [
        still,
        { ...still, yaw: 40, pitch: 15 },
        { ...still, yaw: 200, record: 1, open: 1 },
      ]) {
        const { target, distance } = frame(pkg, config, pose, aspect);
        const tan = Math.tan((config.camera.fov * Math.PI) / 360);
        const placed = placeParts(pkg, config, pose);
        let [wide, high] = [0, 0];
        for (const part of pkg.parts) {
          for (const p of corners(part, placed.get(part.id) as Placement)) {
            const [x, y, z] = turnPoint(p, pose);
            const depth = target[2] + distance - z;
            wide = Math.max(wide, Math.abs(x - target[0]) / depth / tan / aspect);
            high = Math.max(high, Math.abs(y - target[1]) / depth / tan);
          }
        }
        expect(Math.max(wide, high)).toBeLessThan(0.86);
        expect(Math.max(wide, high)).toBeGreaterThan(0.6);
      }
    }
  });
});

function corners(part: Part, at: Placement): [number, number, number][] {
  const { x, y, round } = part.blocks;
  const points: [number, number][] = round
    ? Array.from({ length: 48 }, (_, i) => [
        x * Math.cos((i * Math.PI) / 24),
        y * Math.sin((i * Math.PI) / 24),
      ])
    : [
        [-x, -y],
        [x, -y],
        [x, y],
        [-x, y],
      ];
  return points.map(([px, py]) => [at.x + Math.cos(at.turn) * px, at.y + py, at.z - Math.sin(at.turn) * px]);
}

describe('movement', () => {
  /** Do two flat parts share space? They are sampled as slabs with their own thickness. */
  const collide = (pkg: ReturnType<typeof setup>['pkg'], placed: Map<string, Placement>) => {
    const discs = pkg.parts.filter((part) => part.blocks.round);
    const inners = pkg.parts.filter((part) => part.id.startsWith('inner'));
    const hits: string[] = [];
    for (const disc of discs) {
      const a = placed.get(disc.id) as Placement;
      for (const other of [...discs, ...inners]) {
        if (other === disc || other.id === disc.parent) continue;
        const b = placed.get(other.id) as Placement;
        const near = Math.abs(a.z - b.z) < 2;
        const over = Math.abs(a.x - b.x) < disc.blocks.x + other.blocks.x - 1;
        if (near && over && Math.abs(a.turn - b.turn) < 0.01) hits.push(`${disc.id}/${other.id}`);
      }
    }
    return hits;
  };

  it('never pushes a record through its neighbours', () => {
    for (const name of ['single, two heavy records', 'gatefold', 'box']) {
      const { config, pkg } = setup(scenes[name] as GrooveframeInput);
      for (let t = 0; t <= 1; t += 0.02) {
        for (const move of [{ record: t }, { inner: t }, { explode: t }]) {
          const { pose } = possiblePose(config, { ...still, ...move });
          expect({ name, move, hits: collide(pkg, placeParts(pkg, config, pose)) }).toMatchObject({
            hits: [],
          });
        }
      }
    }
  });

  it('leaves the pocket before layers spread', () => {
    const { config, pkg } = setup({});
    for (let t = 0; t <= 1; t += 0.01) {
      const placed = placeParts(pkg, config, { ...still, explode: t });
      const [sleeve, inner, record] = ['sleeve', 'inner0', 'record0'].map(
        (id) => placed.get(id) as Placement,
      ) as [Placement, Placement, Placement];
      if (Math.abs(inner.z - sleeve.z) > 1 && Math.abs(inner.z - sleeve.z) < 6)
        expect(inner.x).toBeGreaterThan(300);
      if (Math.abs(record.z - inner.z) > 0.3 && Math.abs(record.z - inner.z) < 4)
        expect(record.x - inner.x).toBeGreaterThan(300);
    }
  });

  it('shows the label of an exploded record beside its inner sleeve', () => {
    const { config, pkg } = setup({ camera: { preset: 'exploded' } });
    const pose = basePose(config);
    const placed = placeParts(pkg, config, pose);
    const [inner, record] = ['inner0', 'record0'].map((id) => placed.get(id) as Placement) as [
      Placement,
      Placement,
    ];
    const yaw = (pose.yaw * Math.PI) / 180;
    // How far to the right something appears. What lies further back moves to the left, seen from the spine side.
    const across = (x: number, z: number) => x * Math.cos(yaw) + z * Math.sin(yaw);
    expect(across(record.x, record.z)).toBeGreaterThan(across(inner.x + pkg.width / 2, inner.z));
  });

  it('opens a gatefold flat, with cover, spine and back in one plane', () => {
    const { config, pkg } = setup({ packaging: { type: 'gatefold' } });
    const placed = placeParts(pkg, config, { ...still, open: 1 });
    const [front, back, spine] = ['panelFront', 'panelBack', 'spine'].map(
      (id) => placed.get(id) as Placement,
    ) as [Placement, Placement, Placement];
    expect(front.turn).toBeCloseTo(-Math.PI);
    expect(spine.turn).toBeCloseTo(-Math.PI);
    expect(front.x).toBeLessThan(-pkg.width / 2);
    // Outer skins: each centre minus its own half depth.
    const thickness = config.packaging.boardThickness * (spine.thick ?? 1);
    expect(spine.z).toBeCloseTo(-pkg.depth / 2 + thickness / 2);
    // The sheet inside lies just below the faces of the panels.
    expect(thickness).toBeGreaterThan(0.4 * pkg.depth);
    expect(thickness).toBeLessThan(0.5 * pkg.depth);
    expect(front.z).toBeLessThan(0);
    expect(back.z).toBeLessThan(0);
  });

  it('takes a record out of its inner sleeve when there is no cover', () => {
    const { config, pkg } = setup({ packaging: { type: 'none' }, inner: { type: 'plain' } });
    const { pose } = possiblePose(config, { ...still, record: 1 });
    const placed = placeParts(pkg, config, pose);
    const [sleeve, record] = [placed.get('inner0'), placed.get('record0')] as [Placement, Placement];
    expect(record.x - sleeve.x).toBeGreaterThan(300);
    expect(placeParts(pkg, config, still).get('record0')?.x).toBeCloseTo(sleeve.x);
  });

  it('keeps the camera in front of the surface it zooms in on, however the product is turned', () => {
    for (const input of Object.values(scenes)) {
      const { config, pkg } = setup(input);
      const framing = frame(pkg, config, still, 1);
      for (const [yaw, pitch] of [
        [0, -35],
        [0, 70],
        [60, 0],
        [-40, -60],
        [90, 0],
        [180, 20],
      ] as const)
        for (const [panX, panY] of [
          [0, 0],
          [-72, 62],
          [100, -90],
        ] as const) {
          const pose = { ...still, yaw, pitch, panX, panY, zoom: 40 };
          const [x, y, z] = cameraPosition(pkg, config, framing, pose);
          const gap = z - surfaceDepth(pkg, config, pose, x, y);
          // At this zoom the camera stands a fortieth of the usual distance from the surface.
          expect(gap).toBeGreaterThan(0);
          expect(Math.abs(gap - framing.distance / 40)).toBeLessThan(0.05 * 150);
        }
      // Without zoom nothing moves.
      const plain = cameraPosition(pkg, config, framing, still);
      expect(plain[2]).toBeCloseTo(framing.target[2] + framing.distance);
    }
  });

  it('aims at the package as it stands when a movement is not possible', () => {
    // Exploding a sealed package is refused; its parts must not draw the camera towards places where they are not.
    const { config, pkg } = setup({ film: { enabled: true } });
    const framing = frame(pkg, config, still, 1);
    const close = { ...still, yaw: 30, pitch: -20, panX: -260, zoom: 40 };
    const plain = cameraPosition(pkg, config, framing, close);
    expect(cameraPosition(pkg, config, framing, { ...close, explode: 1, record: 1 })).toEqual(plain);
    // Once the film is off, the same movement does change what the camera looks at.
    const open = setup({ film: { enabled: false } });
    const apart = cameraPosition(open.pkg, open.config, framing, { ...close, explode: 1 });
    expect(Math.abs(apart[2] - plain[2])).toBeGreaterThan(5);
  });

  it('lets the sheet inside a gatefold run on over its creases', () => {
    const { pkg } = setup({ packaging: { type: 'gatefold' } });
    const facing = (id: string, slot: string, side: 1 | -1) => {
      const surface = pkg.parts
        .find((part) => part.id === id)
        ?.surfaces.find(({ surface }) => surface.kind === 'print' && surface.slot === slot);
      if (!surface) throw new Error(`${id} has no ${slot}`);
      const { uv, normal } = surface.mesh;
      let least = 1;
      for (let v = 0; v < uv.length / 2; v++) {
        const n = [0, 1, 2].map((i) => normal[v * 3 + i] as number) as [number, number, number];
        expect(Math.hypot(...n)).toBeCloseTo(1, 4);
        if ((uv[v * 2] as number) * side <= 0) continue;
        // The middle of an edge, away from the rounded ends at the top and at the bottom.
        if (Math.abs(n[1]) < 1e-6) least = Math.min(least, Math.abs(n[2]));
      }
      return least;
    };
    expect(facing('panelFront', 'insideLeft', 1)).toBeGreaterThan(0.95);
    expect(facing('panelBack', 'insideRight', -1)).toBeGreaterThan(0.95);
    expect(facing('spine', 'insideLeft', 1)).toBeGreaterThan(0.95);
    expect(facing('spine', 'insideLeft', -1)).toBeGreaterThan(0.95);
    // Outside, the same hinges are rounded edges.
    expect(facing('panelFront', 'front', -1)).toBeLessThan(0.1);
    expect(facing('panelBack', 'back', 1)).toBeLessThan(0.1);
  });

  it('leaves no slit beside the spine of an open gatefold', () => {
    for (const size of [7, 10, 12] as const) {
      const { config, pkg } = setup({ size, packaging: { type: 'gatefold', boardThickness: 0.6 } });
      const placed = placeParts(pkg, config, { ...still, open: 1 });
      const [left, strip, right] = ['panelFront', 'spine', 'panelBack'].map((id) => {
        const half = (pkg.parts.find((part) => part.id === id) as Part).blocks.x;
        const { x } = placed.get(id) as Placement;
        return [x - half, x + half] as const;
      }) as [readonly [number, number], readonly [number, number], readonly [number, number]];
      expect(strip[0]).toBeLessThan(left[1]);
      expect(right[0]).toBeLessThan(strip[1]);
    }
  });

  it('keeps hinged edges together at every angle', () => {
    const { config, pkg } = setup({ packaging: { type: 'gatefold' } });
    const front = pkg.parts.find((part) => part.id === 'panelFront') as Part;
    for (let open = 0; open <= 1; open += 0.05) {
      const placed = placeParts(pkg, config, { ...still, open });
      const panel = placed.get('panelFront') as Placement;
      const spine = placed.get('spine') as Placement;
      const point = (at: Placement, x: number, z: number) => [
        at.x + Math.cos(at.turn) * x + Math.sin(at.turn) * z,
        at.z - Math.sin(at.turn) * x + Math.cos(at.turn) * z,
      ];
      const depth = 2 * (pkg.depth / 2 - front.rest[2]);
      const t = config.packaging.boardThickness;
      const a = point(panel, -front.blocks.x - t, depth / 2);
      const b = point(spine, pkg.depth / 2, (t * (spine.thick ?? 1)) / 2);
      // The panel moves up to the strip as the sheet unfolds, by a little more than its own thickness.
      const moved = 1.25 * t * Math.sin((open * Math.PI) / 2) ** 2;
      expect(
        Math.hypot((a[0] as number) - (b[0] as number), (a[1] as number) - (b[1] as number)),
      ).toBeCloseTo(moved, 2);
    }
  });

  it('stays flat enough to lie inside its film', () => {
    for (const type of ['sleeve', 'gatefold', 'box'] as const) {
      const { config } = parseConfig({ film: { enabled: true }, packaging: { type }, records: [{}, {}] });
      const pkg = buildPackage(config);
      const placed = placeParts(pkg, config, still);
      for (const part of pkg.parts) {
        const at = placed.get(part.id) as Placement;
        for (const { mesh } of part.surfaces) {
          let far = 0;
          for (let i = 2; i < mesh.position.length; i += 3)
            far = Math.max(far, Math.abs(at.z + Math.cos(at.turn) * (mesh.position[i] as number)));
          expect(far, `${type} ${part.id}`).toBeLessThan(pkg.depth / 2 + 0.05);
        }
      }
    }
  });

  it('refuses to move anything through sealed film', () => {
    const { config } = parseConfig({ film: { enabled: true } });
    const result = possiblePose(config, { ...still, record: 0.7 });
    expect(result.pose.record).toBe(0);
    expect(result.film).toBe(true);
    expect(result.notes).toHaveLength(1);
    const { config: cut } = parseConfig({ film: { enabled: true, opened: 1 } });
    expect(possiblePose(cut, { ...still, record: 0.7 }).pose.record).toBe(0.7);
  });

  it('lifts a lid before anything leaves the box', () => {
    const { config } = parseConfig({ packaging: { type: 'box' } });
    expect(possiblePose(config, { ...still, record: 0.2 }).pose).toMatchObject({
      record: 0,
      open: 0.6000000000000001,
    });
    expect(possiblePose(config, { ...still, record: 1 }).pose).toMatchObject({ record: 1, open: 1 });
  });

  it('keeps the lid off while anything is out, and makes nothing jump as the box opens', () => {
    const { config } = parseConfig({ packaging: { type: 'box' }, inner: { type: 'plain' } });
    for (const [record, inner] of [
      [0.1, 0],
      [0.5, 0.2],
      [0, 0.7],
      [1, 1],
    ] as const) {
      let before = possiblePose(config, { ...still, record, inner, open: 0 }).pose;
      for (let open = 0; open <= 1; open += 0.001) {
        const { pose } = possiblePose(config, { ...still, record, inner, open });
        if (pose.record > 1e-9 || pose.inner > 1e-9) expect(pose.open).toBeCloseTo(1, 9);
        for (const key of ['record', 'inner', 'open'] as const)
          expect(Math.abs(pose[key] - before[key])).toBeLessThan(0.002);
        before = pose;
      }
      const { pose: opened } = possiblePose(config, { ...still, record, inner, open: 1 });
      for (const key of ['record', 'inner', 'open'] as const)
        expect(Math.abs(opened[key] - before[key])).toBeLessThan(0.002);
    }
  });

  it('makes nothing jump as a box explodes with a record on its way out', () => {
    const { config } = parseConfig({ packaging: { type: 'box' }, inner: { type: 'plain' } });
    let before = possiblePose(config, { ...still, record: 0.5 }).pose;
    for (let step = 0; step <= 1000; step++) {
      const explode = step / 1000;
      const { pose } = possiblePose(config, { ...still, record: 0.5, explode });
      for (const key of ['record', 'open'] as const)
        expect(Math.abs(pose[key] - before[key])).toBeLessThan(0.005);
      before = pose;
    }
    expect(before).toMatchObject({ record: 0.5, open: 0 });
  });

  it.each([7, 10, 12])('never takes anything through the side of the lid, at %d inches', (size) => {
    for (const records of [[{}], [{}, {}]]) {
      for (const type of ['none', 'plain']) {
        const { config } = parseConfig({ size, packaging: { type: 'box' }, inner: { type }, records });
        const pkg = buildPackage(config);
        for (let step = 0; step <= 20 * 20; step++) {
          const [explode, record] = [Math.floor(step / 20) / 20, (step % 20) / 19];
          const { pose } = possiblePose(config, { ...still, explode, record, inner: record / 2 });
          const placed = placeParts(pkg, config, pose);
          const lid = placed.get('lid') as Placement;
          for (const { id, blocks } of pkg.parts.filter((part) => /^(record|inner)/.test(part.id))) {
            const at = placed.get(id) as Placement;
            const aside = Math.abs(at.x - lid.x);
            // Right inside the lid, or right beside it, there is no wall in the way.
            if (aside <= pkg.width / 2 - blocks.x || aside >= pkg.width / 2 + blocks.x) continue;
            expect(at.z + Math.abs(blocks.z), `${id}, ${explode}, ${record}`).toBeLessThanOrEqual(lid.z);
          }
        }
      }
    }
  });

  it('does not open a box for an inner sleeve that is not there', () => {
    const { config } = parseConfig({ packaging: { type: 'box' }, inner: { type: 'none' } });
    expect(possiblePose(config, { ...still, inner: 1 }).pose).toMatchObject({ inner: 0, open: 0 });
  });
});

describe('poseAt', () => {
  const { config } = parseConfig({
    camera: { preset: 'front' },
    animation: {
      duration: 4,
      loop: true,
      clips: [
        { target: 'yaw', start: 1, duration: 2, from: 10, to: 50 },
        { target: 'record', start: 0, duration: 4, from: 0, to: 1, ease: 'spring' },
      ],
    },
  });
  it('holds before and after a clip, and repeats', () => {
    expect(poseAt(config, 0).yaw).toBe(10);
    expect(poseAt(config, 2).yaw).toBeCloseTo(30);
    expect(poseAt(config, 3.5).yaw).toBe(50);
    expect(poseAt(config, 9.7)).toEqual(poseAt(config, 9.7 - 8));
  });
  it('gives usable numbers for clips the format would not accept', () => {
    const wild = (clip: object) =>
      ({
        ...config,
        animation: { duration: 2, loop: false, clips: [{ start: 0, ease: 'linear', ...clip }] },
      }) as unknown as typeof config;
    expect(poseAt(wild({ target: 'yaw', duration: 0, from: 5, to: 9 }), 0).yaw).toBe(9);
    for (const to of [0, -3])
      expect(poseAt(wild({ target: 'zoom', duration: 1, from: 1, to }), 2).zoom).toBe(0.1);
  });
  it('never leaves the range of a share, even with a spring', () => {
    for (let t = 0; t < 4; t += 0.05) {
      const { record } = poseAt(config, t);
      expect(record).toBeGreaterThanOrEqual(0);
      expect(record).toBeLessThanOrEqual(1);
    }
  });
});

describe('the contents of an upright box', () => {
  it('stand on its lower wall, beside each other by a hair, and stay inside its walls', () => {
    for (const type of ['plain', 'die-cut', 'none'] as const) {
      for (const size of [7, 10, 12] as const) {
        const input = { size, packaging: { type: 'box' }, inner: { type }, records: [{}, {}, {}] } as const;
        const pkg = buildPackage(parseConfig(input).config);
        const inside = pkg.parts.filter((part) => part.parent === 'base');
        const boardThickness = parseConfig(input).config.packaging.boardThickness;
        const wall = Math.max(boardThickness * 3, 1.4);
        expect(inside).toHaveLength(3);
        for (const part of inside) {
          const under = part.rest[1] - part.blocks.y - (-pkg.height / 2 + wall);
          expect(under, `${type} ${size}`).toBeGreaterThan(0);
          expect(under, `${type} ${size}`).toBeLessThan(0.1);
          expect(Math.abs(part.rest[0]) + part.blocks.x).toBeLessThan(pkg.width / 2 - wall);
          expect(part.rest[1] + part.blocks.y).toBeLessThan(pkg.height / 2 - wall);
        }
        expect(new Set(inside.map((part) => part.rest[0])).size).toBe(3);
      }
    }
  });
});

describe('a box of thick board', () => {
  it.each([0.2, 1, 2, 3])('keeps room between floor and rim of both halves at %d mm', (boardThickness) => {
    const pkg = buildPackage(parseConfig({ packaging: { type: 'box', boardThickness } }).config);
    for (const id of ['base', 'lid']) {
      const part = pkg.parts.find((each) => each.id === id) as Part;
      const inside = part.surfaces.find(({ surface }) => surface.kind === 'board' && surface.inside);
      const depths = Array.from(inside?.mesh.position ?? []).filter((_, i) => i % 3 === 2);
      // Measured from the seam towards the floor, which lies behind in the base and in front in the lid.
      const floor = id === 'base' ? -Math.min(...depths) : Math.max(...depths);
      expect(floor, id).toBeGreaterThan(0.5);
    }
  });
});

describe('the point a product turns about', () => {
  const arrangement = (input: GrooveframeInput) => {
    const { config } = parseConfig(input);
    const pkg = buildPackage(config);
    const { pose } = possiblePose(config, basePose(config));
    const placed = placeParts(pkg, config, pose);
    const points = pkg.parts.flatMap((part) => outline(part, placed.get(part.id) as Placement));
    const middle = (axis: 0 | 2) => {
      const values = points.map((point) => point[axis]);
      return (Math.min(...values) + Math.max(...values)) / 2;
    };
    return { config, pkg, pose, placed, middle: [middle(0), middle(2)] as const };
  };

  it('is the middle of an open gatefold, an open box and a record beside its sleeve', () => {
    for (const input of [
      { packaging: { type: 'gatefold' }, camera: { preset: 'open-gatefold' } },
      { packaging: { type: 'box' }, pose: { open: 1 } },
      { camera: { preset: 'record-out' } },
      { pose: { explode: 1 }, records: [{}, {}] },
    ] satisfies GrooveframeInput[]) {
      const closed = arrangement({ ...input, camera: { preset: 'front' }, pose: {} }).middle;
      const { middle } = arrangement(input);
      expect(middle[0]).toBeCloseTo(closed[0], 6);
      expect(middle[1]).toBeCloseTo(closed[1], 6);
    }
  });

  it('stays put while an animation moves the parts', () => {
    const { config, pkg, pose, placed } = arrangement({ camera: { preset: 'record-out' } });
    const moved = placeParts(pkg, config, { ...pose, record: 0 });
    for (const part of pkg.parts.filter((part) => part.id.startsWith('panel')))
      expect(moved.get(part.id)).toEqual(placed.get(part.id));
  });

  it('keeps an open gatefold in the middle of the picture all the way round', () => {
    const { config, pkg, pose } = arrangement({
      packaging: { type: 'gatefold' },
      camera: { preset: 'open-gatefold' },
    });
    const [front, back] = [0, 180].map((yaw) => frame(pkg, config, { ...pose, yaw, pitch: 0 }, 1).target[0]);
    expect(Math.abs((front as number) - (back as number))).toBeLessThan(6);
  });
});

describe('one record of several', () => {
  const right = (type: string, inner: string, pose: Partial<Pose>) => {
    const { config } = parseConfig({
      packaging: { type },
      inner: { type: inner },
      records: [{}, {}, {}],
      pose,
    });
    const pkg = buildPackage(config);
    const placed = placeParts(pkg, config, possiblePose(config, basePose(config)).pose);
    return [0, 1, 2].map((i) => (placed.get(`record${i}`)?.x ?? 0) - (placed.get('record0')?.x ?? 0));
  };

  it.each([
    ['sleeve', 'none'],
    ['sleeve', 'plain'],
    ['gatefold', 'plain'],
    ['box', 'plain'],
    ['none', 'none'],
    ['none', 'plain'],
  ])('comes out alone: %s package, %s inner sleeve', (type, inner) => {
    const [first, second, third] = right(type, inner, { record: 1, only: 1 }) as [number, number, number];
    expect(second - first).toBeGreaterThan(200);
    expect(second - third).toBeGreaterThan(200);
  });

  it('means the last one when the number is too high, and all of them at 0', () => {
    const [, , third] = right('sleeve', 'none', { record: 1, only: 3 }) as [number, number, number];
    expect(third).toBeGreaterThan(200);
    const fanned = right('sleeve', 'none', { record: 1 }) as [number, number, number];
    expect(fanned[1]).toBeLessThan(-20);
    expect(fanned[2]).toBeLessThan(fanned[1]);
  });

  it('never passes through those above it in a box', () => {
    const { config } = parseConfig({
      packaging: { type: 'box' },
      inner: { type: 'none' },
      records: [{}, {}],
    });
    const pkg = buildPackage(config);
    for (let out = 0; out <= 1; out += 0.02) {
      const placed = placeParts(pkg, config, { ...still, record: out, open: 1, only: 1 });
      const [above, taken] = ['record0', 'record1'].map((id) => placed.get(id) as { x: number; z: number });
      // Side by side they may pass; one over the other, the upper one stays above.
      if (Math.abs((taken?.x ?? 0) - (above?.x ?? 0)) < 2 * pkg.recordRadius)
        expect(above?.z ?? 0).toBeGreaterThan(taken?.z ?? 0);
    }
  });
});

describe('a paper sleeve', () => {
  const sleeve = (size: 7 | 10 | 12, type: 'plain' | 'die-cut') => {
    const pkg = buildPackage(parseConfig({ size, inner: { type } }).config);
    const [inner, disc] = ['inner0', 'record0'].map((id) => pkg.parts.find((part) => part.id === id) as Part);
    return { inner: inner as Part, disc: disc as Part };
  };
  const points = (part: Part) =>
    part.surfaces.flatMap(({ mesh: { position: p } }) =>
      Array.from(
        { length: p.length / 3 },
        (_, i) => [p[3 * i], p[3 * i + 1], p[3 * i + 2]] as [number, number, number],
      ),
    );

  it.each([
    [7, 'plain'],
    [10, 'die-cut'],
    [12, 'plain'],
    [12, 'die-cut'],
  ] as const)('of %i inches, %s, closes to its folds and leaves room for the record', (size, type) => {
    const { inner, disc } = sleeve(size, type);
    for (const { mesh } of inner.surfaces) checkMesh(mesh);
    const all = points(inner);
    const x = Math.max(...all.map((point) => point[0]));
    const thick = Math.max(...all.map((point) => point[2]));
    const at = (test: (point: [number, number, number]) => boolean) =>
      Math.max(...all.filter(test).map((point) => Math.abs(point[2])));
    // A fold is as thin as paper, the mouth stands open. A tall narrow wall would shine through the cover.
    expect(at((point) => point[0] < 0.001 - x)).toBeLessThan(0.2);
    expect(thick).toBeGreaterThan(0.8);
    const flat = Math.min(...all.filter((point) => point[2] === thick).map((point) => point[0]));
    const rim = Math.max(...points(disc).map((point) => Math.hypot(point[0], point[1])));
    expect(-flat).toBeGreaterThanOrEqual(rim - 0.01);
  });
});
