import type { ArtworkSlot, GrooveframeConfig, RecordConfig } from './config.js';
import type { MeshData } from './mesh.js';
import { recordDimensions, recordMeshes } from './record.js';
import { type Bow, collar, innerSleeve, pocket, tray } from './shell.js';
import { creased, halfSlab, turnToBack } from './slab.js';

/** What a mesh is made of, and where its artwork comes from. */
export type Surface =
  | {
      readonly kind: 'print' | 'paper';
      /** The record that an inner sleeve belongs to. */
      readonly record?: number;
      readonly slot: ArtworkSlot;
      /** Printed area in millimetres, centred on uv 0,0. */
      readonly area: readonly [number, number];
      /**
       * The spine is printed on the same mesh as the face. Position of the fold on u, the depth of the spine, and which
       * half of it this mesh carries (-1: towards the front).
       */
      readonly spine?: { readonly fold: number; readonly depth: number; readonly half: 1 | -1 };
      /** The picture is wider than this area: it reaches over the fold. Its own width, and its middle seen from here. */
      readonly picture?: { readonly width: number; readonly shift: number };
      /** The strip in the fold of a gatefold, where the two inside pictures meet halfway. Width of one picture. */
      readonly seam?: number;
    }
  | { readonly kind: 'board'; readonly inside: boolean }
  | { readonly kind: 'vinyl'; readonly record: number; readonly side: 1 | -1 }
  | {
      readonly kind: 'label';
      readonly record: number;
      readonly slot: 'labelA' | 'labelB';
      readonly radius: number;
    };

export interface Part {
  readonly id: string;
  readonly parent?: string;
  readonly surfaces: readonly { readonly mesh: MeshData; readonly surface: Surface }[];
  /** The flat shape that blocks light: half-sizes, or a radius when round. */
  readonly blocks: { readonly x: number; readonly y: number; readonly round: boolean; readonly z: number };
  /** Shape of the faces of a sleeve whose boards bow apart. Whatever lies on them has to follow it. */
  readonly bow?: Bow;
  /** Resting place inside its parent. */
  readonly rest: readonly [number, number, number];
}

export interface Package {
  readonly parts: readonly Part[];
  /** Outer size of the closed package, which is also what the film wraps. */
  readonly width: number;
  readonly height: number;
  readonly depth: number;
  readonly recordRadius: number;
  /** The parts that a sticker or the front view belongs to. */
  readonly frontPart: string;
  readonly backPart: string;
  readonly notes: readonly string[];
}

/** Typical sizes, in millimetres. Sources: docs/REFERENCES.md. */
const SLEEVES = {
  7: { width: 185, height: 185, spine: 3, inner: [180, 180] },
  10: { width: 265, height: 260, spine: 3.5, inner: [253, 254] },
  12: { width: 315, height: 312, spine: 3, inner: [304, 309] },
} as const;
const PAPER = 0.1;
const PLAY = 0.15;

interface Content {
  readonly parts: Part[];
  readonly depth: number;
}

/** Turns a configuration into parts with real thickness, stacked without touching. */
export function buildPackage(config: GrooveframeConfig): Package {
  const { size, packaging, records } = config;
  const sizes = SLEEVES[size];
  const board = packaging.boardThickness;
  const notes: string[] = [];
  const type = packaging.type;
  const d = recordDimensions({ size });
  const contents = records.map((record, i) => content(config, record, i));

  if (type === 'none') {
    // Records alone, fanned behind each other.
    const parts = contents.flatMap(({ parts }, i) =>
      parts.map((part) => (part.parent ? part : { ...part, rest: [0, 0, -i * 6] as const })),
    );
    return {
      parts,
      width: d.radius * 2,
      height: d.radius * 2,
      depth: contents[0]?.depth ?? 2,
      recordRadius: d.radius,
      frontPart: 'record0',
      backPart: 'record0',
      notes,
    };
  }

  if (type === 'sleeve') {
    const filled = contents.reduce((sum, { depth }) => sum + depth + PLAY, PLAY);
    if (contents.length > 2) notes.push('A sleeve holds at most two records in practice.');
    const depth = Math.max(packaging.spine || sizes.spine, filled + 2 * board);
    if (packaging.spine && depth > packaging.spine)
      notes.push(
        `The spine is ${depth.toFixed(1)} mm deep: the contents need more than ${packaging.spine} mm.`,
      );
    const shell = pocketPart(
      'sleeve',
      config,
      { width: sizes.width, height: sizes.height, depth, gape: gape(config, 0.7) },
      'front',
      'back',
      true,
    );
    return {
      parts: [shell, ...stack(contents, 'sleeve', 0)],
      width: sizes.width,
      height: sizes.height,
      depth,
      recordRadius: d.radius,
      frontPart: 'sleeve',
      backPart: 'sleeve',
      notes,
    };
  }

  if (type === 'gatefold') {
    // Records go into the back panel first, then the front one, as on most double albums.
    const back = contents.filter((_, i) => i % 2 === 0);
    const front = contents.filter((_, i) => i % 2 === 1);
    const need = (list: Content[]) => list.reduce((sum, { depth }) => sum + depth + PLAY, PLAY) + 2 * board;
    const [frontDepth, backDepth] = [
      Math.max(need(front), 2 * board + 0.3),
      Math.max(need(back), 2 * board + 0.3),
    ];
    const spare = Math.max((packaging.spine || (size === 12 ? 6 : 4)) - frontDepth - backDepth, 0) / 2;
    const [df, db] = [frontDepth + spare, backDepth + spare];
    const depth = df + db;
    if (packaging.spine && depth > packaging.spine + 0.05)
      notes.push(
        `The spine is ${depth.toFixed(1)} mm deep: the contents need more than ${packaging.spine} mm.`,
      );
    const width = sizes.width - board;
    const x = board / 2;
    // Inside, one sheet covers both panels and the strip between them.
    const strip = depth;
    const spine: Part = {
      id: 'spine',
      surfaces: spineBoard(depth, sizes.height, board, width + strip / 2),
      blocks: { x: depth / 2, y: sizes.height / 2, round: false, z: 0 },
      rest: [0, 0, 0],
    };
    const panel = (id: string, depth: number, outer: ArtworkSlot, inner: ArtworkSlot) =>
      pocketPart(
        id,
        config,
        { width, height: sizes.height, depth, gape: gape(config, 0.5) },
        outer,
        inner,
        false,
        strip / 2,
      );
    return {
      parts: [
        { ...panel('panelBack', db, 'insideRight', 'back'), rest: [x, 0, -depth / 2 + db / 2] },
        spine,
        { ...panel('panelFront', df, 'front', 'insideLeft'), rest: [x, 0, depth / 2 - df / 2] },
        ...stack(back, 'panelBack', 0),
        ...stack(front, 'panelFront', 0),
      ],
      width: sizes.width,
      height: sizes.height,
      depth,
      recordRadius: d.radius,
      frontPart: 'panelFront',
      backPart: 'panelBack',
      notes,
    };
  }

  // A rigid box with a shoulder: lid and base are flush and meet in a seam, and a collar in the base guides the lid.
  const wall = Math.max(board * 3, 1.4);
  const filled = contents.reduce((sum, { depth }) => sum + depth + 0.4, 1);
  const depth = Math.max(packaging.spine || 24, filled + 2 * wall);
  if (packaging.spine && depth > packaging.spine)
    notes.push(`The box is ${depth.toFixed(1)} mm deep: the contents need more than ${packaging.spine} mm.`);
  const [width, height] = [sizes.width + 4 * wall + 3, sizes.height + 4 * wall + 3];
  const seam = 0.35;
  // Never shallower than its own floor, however thick the board.
  const baseDepth = Math.max(0.36 * depth, wall + 2);
  const lidDepth = depth - baseDepth - seam;
  const trayPart = (id: string, slot: ArtworkSlot, own: number, z: number, back: boolean): Part => {
    const meshes = tray(width, height, own, wall);
    const turn = back ? turnToBack : (mesh: MeshData) => mesh;
    const guide = collar(width - 2 * wall - 0.6, height - 2 * wall - 0.6, 0.55 * lidDepth, wall * 0.6);
    return {
      id,
      surfaces: [
        { mesh: turn(meshes.outside), surface: { kind: 'print', slot, area: [width, height] } },
        { mesh: turn(meshes.lip), surface: { kind: 'board', inside: false } },
        { mesh: turn(meshes.inside), surface: { kind: 'board', inside: true } },
        ...(back ? [{ mesh: turn(guide), surface: { kind: 'board', inside: true } as const }] : []),
      ],
      blocks: { x: width / 2, y: height / 2, round: false, z: (back ? -1 : 1) * (own - wall * 0.5) },
      rest: [0, 0, z],
    };
  };
  const rim = -depth / 2 + baseDepth;
  return {
    parts: [
      trayPart('base', 'back', baseDepth, rim, true),
      trayPart('lid', 'front', lidDepth, rim + seam, false),
      ...settled(stack(contents, 'base', -depth / 2 + wall + filled / 2 - rim), height / 2 - wall, wall),
    ],
    width,
    height,
    depth,
    recordRadius: d.radius,
    frontPart: 'lid',
    backPart: 'base',
    notes,
  };
}

/** How far a mouth bows open, in millimetres. Shrink-wrap presses it shut, even after the film is cut. */
const gape = (config: GrooveframeConfig, loose: number) => (config.film.enabled ? 0 : loose);

function pocketPart(
  id: string,
  config: GrooveframeConfig,
  shape: { width: number; height: number; depth: number; gape: number },
  front: ArtworkSlot,
  back: ArtworkSlot,
  spine: boolean,
  /** How far an inside picture reaches over the fold beside it. */
  over = 0,
): Part {
  const board = config.packaging.boardThickness;
  const meshes = pocket({ ...shape, board, seed: config.seed });
  const area = [shape.width, shape.height] as const;
  // The fold sits where the face starts to turn.
  const fold = shape.width / 2 - Math.min(board * 0.95, shape.depth / 2);
  const print = (slot: ArtworkSlot, half: 1 | -1): Surface => ({
    kind: 'print',
    slot,
    area,
    ...(spine ? { spine: { fold, depth: shape.depth, half } } : {}),
    ...(over && slot === 'insideLeft' ? { picture: { width: shape.width + over, shift: over / 2 } } : {}),
    ...(over && slot === 'insideRight' ? { picture: { width: shape.width + over, shift: -over / 2 } } : {}),
  });
  // Both inside pictures lie on one sheet, which runs on into the strip between them.
  const joined = (mesh: MeshData, slot: ArtworkSlot) =>
    slot === 'insideLeft' || slot === 'insideRight'
      ? creased(mesh, slot === 'insideLeft' ? 1 : -1, shape.width / 2, board)
      : mesh;
  return {
    id,
    surfaces: [
      { mesh: joined(meshes.front, front), surface: print(front, -1) },
      { mesh: joined(meshes.back, back), surface: print(back, 1) },
      { mesh: meshes.lip, surface: { kind: 'board', inside: false } },
      { mesh: meshes.inside, surface: { kind: 'board', inside: true } },
    ],
    ...(meshes.bow ? { bow: meshes.bow } : {}),
    blocks: { x: shape.width / 2, y: shape.height / 2, round: false, z: 0 },
    rest: [0, 0, 0],
  };
}

/** The strip between the panels of a gatefold. It lies in its own XY plane and is turned into place by the hinge. */
function spineBoard(depth: number, height: number, board: number, picture: number): Part['surfaces'] {
  const shape = { width: depth, height, depth: board, edgeRadius: board * 0.4, cornerRadius: board * 0.4 };
  const outside = halfSlab(shape);
  return [
    { mesh: outside, surface: { kind: 'print', slot: 'spine', area: [depth, height] } },
    {
      mesh: creased(turnToBack(outside), 0, depth / 2, board),
      surface: { kind: 'print', slot: 'insideLeft', area: [depth, height], seam: picture },
    },
  ];
}

/** One record, in its inner sleeve when there is one. */
function content(config: GrooveframeConfig, record: RecordConfig, i: number): Content {
  const { size } = config;
  const options = { size, weight: record.weight, largeHole: record.largeHole } as const;
  const d = recordDimensions(options);
  const meshes = recordMeshes(options);
  const turned = { vinyl: turnToBack(meshes.vinyl), label: turnToBack(meshes.label) };
  const label = (slot: 'labelA' | 'labelB'): Surface => ({ kind: 'label', record: i, slot, radius: d.label });
  const disc: Part = {
    id: `record${i}`,
    ...(config.inner.type === 'none' ? {} : { parent: `inner${i}` }),
    surfaces: [
      { mesh: meshes.vinyl, surface: { kind: 'vinyl', record: i, side: 1 } },
      { mesh: turned.vinyl, surface: { kind: 'vinyl', record: i, side: -1 } },
      { mesh: meshes.label, surface: label('labelA') },
      { mesh: turned.label, surface: label('labelB') },
    ],
    blocks: { x: d.radius, y: d.radius, round: true, z: 0 },
    // It has sunk in its sleeve. The hole is as large as the label, so a crescent of vinyl shows above it.
    rest: [0, config.inner.type === 'none' ? 0 : -2, 0],
  };
  const thickness = d.labelThickness + 0.06;
  if (config.inner.type === 'none') return { parts: [disc], depth: thickness };
  const [width, height] = SLEEVES[size].inner;
  const depth = thickness + 2 * PAPER + 0.1;
  const sleeve = innerSleeve({
    width,
    height,
    depth,
    hole: config.inner.type === 'die-cut' ? d.label : 0,
  });
  const paper = (slot: ArtworkSlot): Surface => ({ kind: 'paper', slot, record: i, area: [width, height] });
  return {
    parts: [
      {
        id: `inner${i}`,
        surfaces: [
          { mesh: sleeve.front, surface: paper('innerFront') },
          { mesh: sleeve.back, surface: paper('innerBack') },
          { mesh: sleeve.inside, surface: { kind: 'board', inside: true } },
        ],
        blocks: { x: width / 2, y: height / 2, round: false, z: 0 },
        rest: [0, 0, 0],
      },
      disc,
    ],
    depth,
  };
}

/**
 * Contents of an upright box stand on its lower wall, and none stands exactly behind another: seen through the spindle
 * hole of the first, holes in one line would look like a thread.
 */
function settled(parts: readonly Part[], floor: number, play: number): Part[] {
  let n = 0;
  return parts.map((part) => {
    if (part.parent !== 'base') return part;
    const aside = [0, 0.8, -0.6, 0.4, -0.9][n++ % 5] as number;
    return {
      ...part,
      rest: [Math.min(play, 1) * aside, part.blocks.y - floor + 0.05, part.rest[2]] as const,
    };
  });
}

/** Lays contents behind each other inside a pocket, centred on z. */
function stack(contents: readonly Content[], parent: string, z: number): Part[] {
  const total = contents.reduce((sum, { depth }) => sum + depth + PLAY, -PLAY);
  let front = z + total / 2;
  return contents.flatMap(({ parts, depth }) => {
    const at = front - depth / 2;
    front -= depth + PLAY;
    return parts.map((part) => (part.parent ? part : { ...part, parent, rest: [0, 0, at] as const }));
  });
}
