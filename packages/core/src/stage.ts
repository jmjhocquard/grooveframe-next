import type { ClipConfig, GrooveframeConfig } from './config.js';
import type { Package, Part } from './package.js';

/** Everything that moves. Angles in degrees; record, inner, open and explode from 0 to 1. */
export interface Pose {
  readonly yaw: number;
  readonly pitch: number;
  readonly spin: number;
  readonly record: number;
  readonly inner: number;
  /** The one record that comes out, counted from 0, or null for all of them. */
  readonly only: number | null;
  readonly open: number;
  readonly explode: number;
  readonly zoom: number;
  readonly panX: number;
  readonly panY: number;
}

export interface CameraPreset {
  readonly pose: Pose;
  /** Point to look at instead of the middle of the picture: a part and a place on it, as a share of its half-size. */
  readonly focus?: { readonly part: 'front' | 'record'; readonly x: number; readonly y: number };
}

const REST: Pose = {
  yaw: 0,
  pitch: 0,
  spin: 0,
  record: 0,
  inner: 0,
  only: null,
  open: 0,
  explode: 0,
  zoom: 1,
  panX: 0,
  panY: 0,
};
const preset = (pose: Partial<Pose>, focus?: CameraPreset['focus']): CameraPreset => ({
  pose: { ...REST, ...pose },
  ...(focus ? { focus } : {}),
});

export const CAMERA_PRESETS: Readonly<Record<GrooveframeConfig['camera']['preset'], CameraPreset>> = {
  front: preset({}),
  'three-quarter': preset({ yaw: 28, pitch: 7 }),
  rear: preset({ yaw: 180 }),
  spine: preset({ yaw: 62, pitch: 8, zoom: 1.5 }, { part: 'front', x: -0.35, y: 0.3 }),
  'groove-macro': preset({ pitch: 48, yaw: -14, record: 1, zoom: 9 }, { part: 'record', x: 0.52, y: 0.5 }),
  'open-gatefold': preset({ open: 0.93, pitch: 16 }),
  'partly-out': preset({ yaw: 14, pitch: 5, record: 0.36 }),
  'record-out': preset({ yaw: 8, pitch: 6, record: 1 }),
  floating: preset({ yaw: 32, pitch: -14, record: 0.5 }),
  exploded: preset({ yaw: 40, pitch: 16, explode: 1 }),
};

/** The pose a configuration asks for, before any animation. */
export function basePose(config: GrooveframeConfig): Pose {
  const { pose } = CAMERA_PRESETS[config.camera.preset];
  const set = Object.fromEntries(Object.entries(config.pose).filter(([, value]) => value !== null));
  return { ...pose, ...set };
}

/**
 * Keeps a pose physically possible: nothing passes through intact film, a closed lid or a closed fold. Returns what had
 * to change, in words.
 */
export function possiblePose(
  config: GrooveframeConfig,
  pose: Pose,
): { pose: Pose; film: boolean; notes: string[] } {
  const notes: string[] = [];
  const type = config.packaging.type;
  let { record, inner, open, explode } = pose;
  const alone = pose.only !== null && config.records.length > 1;
  if (type === 'none') {
    // Nothing to open and no cover to leave, but a record can still leave its inner sleeve, or the others.
    const out = config.inner.type === 'none' && !alone ? 0 : record;
    const sleeve = alone && config.inner.type !== 'none' ? inner : 0;
    if (open > 0) notes.push('There is no packaging to open; "open" is ignored.');
    return { pose: { ...pose, inner: sleeve, open: 0, record: out }, film: false, notes };
  }
  if (type === 'sleeve' && open > 0) {
    notes.push('A sleeve does not unfold; "open" is ignored.');
    open = 0;
  }
  const film = config.film.enabled;
  const cut = film && config.film.opened >= 0.3;
  if (film && !cut && (record > 0 || inner > 0 || open > 0 || explode > 0)) {
    notes.push(
      'The film is sealed, so the package stays closed. Raise film.opened to cut it along the mouth.',
    );
    record = inner = open = explode = 0;
  }
  if (config.inner.type === 'none') inner = 0;
  if (type === 'box' && open < 1 && explode < 1 && (record > 0 || inner > 0)) {
    // The lid has to be off first: the first part of the movement lifts it. The further it is off already, the shorter
    // that part, down to nothing for an open box, so that no value of `open` makes the contents jump. Exploding takes the
    // lid away as well, slowly enough that the rule may fade only over its whole range.
    const needed = 1 - explode;
    const lifting = (needed * (1 - open)) / 3;
    const after = (share: number) => Math.max((share - lifting) / (1 - lifting), 0);
    open += needed * (Math.min(open + 3 * Math.max(record, inner), 1) - open);
    record = after(record);
    inner = after(inner);
  }
  // Cut film still holds a closed package, but not an unfolded or exploded one.
  return {
    pose: { ...pose, record, inner, open, explode },
    film: film && open === 0 && explode === 0,
    notes,
  };
}

/** Where a part is: a position, a turn about the vertical axis and a spin about its own axis, in radians. */
export interface Placement {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly turn: number;
  readonly spin: number;
  /** Thickness in multiples of the resting one. 1 when absent. */
  readonly thick?: number;
}

const ramp = (from: number, to: number, t: number) => {
  const x = Math.min(Math.max((t - from) / (to - from), 0), 1);
  return x * x * (3 - 2 * x);
};

/**
 * Places every part for a pose. The product turns about the origin, where the middle of its configured arrangement lies: an
 * open gatefold or a record beside its sleeve turns about its own middle. A movement does not shift that point. The pose's
 * own yaw and pitch are not applied.
 */
export function placeParts(pkg: Package, config: GrooveframeConfig, pose: Pose): Map<string, Placement> {
  const { pose: own } = possiblePose(config, basePose(config));
  const placed = arrange(pkg, config, pose);
  if (own.record === 0 && own.inner === 0 && own.open === 0 && own.explode === 0) return placed;
  const middle = (at: Pose): [number, number] => {
    const parts = arrange(pkg, config, at);
    const points = pkg.parts.flatMap((part) => outline(part, parts.get(part.id) as Placement));
    const mid = (axis: 0 | 2) => {
      const values = points.map((point) => point[axis]);
      return (Math.min(...values) + Math.max(...values)) / 2;
    };
    return [mid(0), mid(2)];
  };
  const [x, z] = middle(own);
  // Measured from the closed product, which stays where it always is.
  const [restX, restZ] = middle({ ...own, record: 0, inner: 0, open: 0, explode: 0 });
  return new Map(
    [...placed].map(([id, at]) => [id, { ...at, x: at.x - x + restX, z: at.z - z + restZ }] as const),
  );
}

function arrange(pkg: Package, config: GrooveframeConfig, pose: Pose): Map<string, Placement> {
  const out = new Map<string, Placement>();
  const { type } = config.packaging;
  const { width: w, depth: d, recordRadius: radius } = pkg;
  const angle = type === 'gatefold' ? pose.open * Math.PI : 0;
  // Closed, the spine strip lies beside the panels; opened flat, they lie end to end. The panels move up to the strip by
  // the thickness of the board and a little more, as the folded sheet does, or a slit would show between them.
  const closing = 1.25 * config.packaging.boardThickness * Math.sin(angle / 2) ** 2;
  const e = pose.explode;
  // Exploding pulls the contents out through the mouth, spreads the layers in depth, then brings them back in line.
  const slide = ramp(0, 0.4, e);
  const spread = ramp(0.4, 0.7, e);
  const line = ramp(0.7, 1, e);
  const layers = pkg.parts.filter((part) => /^(inner|record)/.test(part.id)).length;
  const gap = Math.max(46, radius * 0.42);

  // Contents from front to back as they rest, whichever pocket holds them.
  const depthOf = (part: Part): number => part.rest[2] + (parents.get(part.parent ?? '')?.rest[2] ?? 0);
  const parents = new Map(pkg.parts.map((part) => [part.id, part]));
  const order = pkg.parts
    .filter((part) => /^(inner|record)/.test(part.id) && !part.parent?.startsWith('inner'))
    .sort((a, b) => depthOf(b) - depthOf(a))
    .map((part) => part.id);

  // One record alone, or all of them fanned out. A number past the last record means the last.
  const only = pose.only === null ? null : Math.min(Math.round(pose.only), config.records.length - 1);
  const share = (i: number) => (only === null ? 1 - 0.3 * i : i === only ? 1 : 0);

  for (const part of pkg.parts) {
    let [x, y, z] = part.rest;
    let turn = 0;
    let spin = 0;
    let thick = 1;
    if (part.id === 'spine') {
      const [c, s] = [Math.cos(angle / 2), Math.sin(angle / 2)];
      const half = part.blocks.x;
      // Unfolded, the sheet inside is drawn tight from panel to panel. It rises from the spine to just below their faces.
      const board = config.packaging.boardThickness;
      thick = 1 + ramp(0.75, 1, s) * Math.max((0.48 * d) / board - 1, 0);
      const t = (board * thick) / 2;
      x = -w / 2 + c * t - s * half;
      z = -d / 2 + s * t + c * half;
      turn = -Math.PI / 2 - angle / 2;
    } else if (part.id === 'panelFront' && angle > 0) {
      // The outer skins of cover, spine and back are one sheet, so each hinge is a fold in that sheet.
      const [hx, hz] = [-w / 2 - Math.sin(angle / 2) * d, -d / 2 + Math.cos(angle / 2) * d];
      const [vx, vz] = [x - closing + w / 2, z - d / 2];
      x = hx + Math.cos(angle) * vx - Math.sin(angle) * vz;
      z = hz + Math.sin(angle) * vx + Math.cos(angle) * vz;
      turn = -angle;
    } else if (part.id === 'panelBack') {
      x -= closing;
    } else if (part.id === 'lid') {
      z += pose.open > 0 ? ramp(0, 0.45, pose.open) * (d + 26) : 0;
      x -= ramp(0.35, 1, pose.open) * w * 1.05;
      z += e * gap * (layers + 1) * 0.5;
    } else if (part.id === 'base') {
      z -= e * gap * (layers + 1) * 0.5;
    } else {
      const match = /^(inner|record)(\d+)$/.exec(part.id);
      if (match) {
        const [, kind, digits] = match as unknown as [string, 'inner' | 'record', string];
        const i = Number(digits);
        const free = w / 2 + radius + 10;
        const amount = (kind === 'inner' ? pose.inner : pose.record) * share(i);
        const rank = Math.max(order.indexOf(part.id), 0);
        const layer = i * 2 + (kind === 'record' ? 1 : 0);
        if (type === 'box') {
          // One can leave at a time: its sleeve lifts out with the record inside, then the record slides out of it.
          const top = only ?? 0;
          const sleeved = part.parent?.startsWith('inner');
          const lift = kind === 'inner' ? Math.max(pose.inner, pose.record) : pose.record;
          if (i === top) x += ramp(0.35, 1, kind === 'inner' ? pose.inner : pose.record) * free;
          if (i === top && !sleeved) z += ramp(0, 0.4, lift) * (d + 20);
          // Those above it are held up until it has left, and laid back.
          if (i < top && !sleeved) {
            const out = Math.max(pose.inner, pose.record);
            z += ramp(0, 0.35, out) * (1 - ramp(0.85, 1, out)) * (d + 60);
          }
          // Base and contents spread evenly between base and lid.
          if (kind === 'inner') z += e * gap * ((layers + 1) * 0.5 + (layers - 1) / 2 - layer);
          else z += e * gap * (sleeved ? -1 : (layers + 1) * 0.5 + (layers - 1) / 2 - layer);
        } else if (type === 'none') {
          z -= e * gap * 0.6 * i;
          x += e * radius * 0.35 * i;
          // Without a cover a record can still leave its inner sleeve.
          x += amount * free;
        } else {
          x += amount * free;
          const out = part.parent?.startsWith('inner') ? w * 0.99 + 8 : (w + 8) * (1 + 0.35 * rank);
          // A record stops further out than its inner sleeve, so that its label shows from the spine side too.
          x += slide * (1 - line) * out + line * w * (part.parent?.startsWith('inner') ? 0.72 : 0.4);
          // Contents hinged to an opened cover never explode, so these offsets are along the resting depth.
          z -=
            spread *
            gap *
            (part.parent?.startsWith('inner') ? 1 : 1 + rank * (config.inner.type === 'none' ? 1 : 2));
        }
        if (kind === 'record') spin = (pose.spin * Math.PI) / 180;
      }
    }
    const parent = part.parent ? out.get(part.parent) : undefined;
    if (parent) {
      const [c, s] = [Math.cos(parent.turn), Math.sin(parent.turn)];
      out.set(part.id, {
        x: parent.x + c * x + s * z,
        y: parent.y + y,
        z: parent.z - s * x + c * z,
        turn: parent.turn + turn,
        spin,
      });
    } else out.set(part.id, { x, y, z, turn, spin, ...(thick === 1 ? {} : { thick }) });
  }
  return out;
}

export interface Framing {
  /** Point at the centre of the picture, in product space after yaw and pitch. */
  readonly target: readonly [number, number, number];
  readonly distance: number;
}

/** Rotates a point by the product's yaw, then its pitch. */
export function turnPoint(
  p: readonly [number, number, number],
  pose: Pick<Pose, 'yaw' | 'pitch'>,
): [number, number, number] {
  const [a, b] = [(pose.yaw * Math.PI) / 180, (pose.pitch * Math.PI) / 180];
  const x = Math.cos(a) * p[0] + Math.sin(a) * p[2];
  const z = -Math.sin(a) * p[0] + Math.cos(a) * p[2];
  return [x, Math.cos(b) * p[1] - Math.sin(b) * z, Math.sin(b) * p[1] + Math.cos(b) * z];
}

/** Corners of a part, or points around its rim. */
export function outline(part: Part, at: Placement): [number, number, number][] {
  const { x, y, round, z } = part.blocks;
  const points: [number, number][] = round
    ? Array.from({ length: 24 }, (_, i) => [
        x * Math.cos((i * Math.PI) / 12),
        y * Math.sin((i * Math.PI) / 12),
      ])
    : [
        [-x, -y],
        [x, -y],
        [x, y],
        [-x, y],
      ];
  const [c, s] = [Math.cos(at.turn), Math.sin(at.turn)];
  return points.map(([px, py]) => [at.x + c * px + s * z, at.y + py, at.z - s * px + c * z]);
}

/**
 * The poses an animation passes through: evenly in time, and the start, the end and the middle part of every movement, so
 * that a short one in a long animation is not missed. None when nothing moves.
 */
export function posesOf(config: GrooveframeConfig, count = 32): Pose[] {
  const { duration, clips } = config.animation;
  if (duration <= 0 || clips.length === 0) return [];
  const times = Array.from({ length: count }, (_, i) => (i / (count - 1)) * duration);
  for (const clip of clips)
    for (const share of [0, 0.25, 0.5, 0.75, 1]) times.push(clip.start + share * clip.duration);
  // The last one lies just before the end, where a loop has not started again yet.
  // Movements often begin together or where another ends: moments that fall together count once.
  const seen = new Map(
    times.map((time) => [Math.round((time / duration) * 1e5), Math.min(time, duration * 0.99999)]),
  );
  return [...seen.values()].map((time) => possiblePose(config, poseAt(config, time)).pose);
}

/**
 * Places the camera so that the whole product fits. The camera looks along -Z; the product turns in front of it. With
 * `through`, it stands where every one of those poses fits too, so that a movement never leaves the picture.
 */
export function frame(
  pkg: Package,
  config: GrooveframeConfig,
  pose: Pose,
  aspect: number,
  margin = 0.1,
  through: readonly Pose[] = [],
): Framing {
  const placed = placeParts(pkg, config, pose);
  const pointsAt = (pose: Pose, placed: Map<string, Placement>) =>
    pkg.parts.flatMap((part) =>
      outline(part, placed.get(part.id) as Placement).map((p) => turnPoint(p, pose)),
    );
  const points = [
    ...pointsAt(pose, placed),
    ...through.flatMap((other) => pointsAt(other, placeParts(pkg, config, other))),
  ];
  const tan = Math.tan((config.camera.fov * Math.PI) / 360);
  const share = 1 - 2 * margin;
  // Slide the camera until the outline is centred, then move back until it fits; perspective makes the two depend on
  // each other, so repeat.
  let [cx, cy, distance] = [0, 0, 2000];
  const most = (values: number[]) => values.reduce((a, b) => Math.max(a, b), Number.NEGATIVE_INFINITY);
  const mid = (values: number[]) => (most(values) - most(values.map((v) => -v))) / 2;
  const zs = points.map((p) => p[2]);
  const middle = mid(zs);
  for (let i = 0; i < 12; i++) {
    const depth = (p: readonly number[]) => Math.max(distance + middle - (p[2] as number), 1);
    cx += mid(points.map((p) => (p[0] - cx) / depth(p))) * distance;
    cy += mid(points.map((p) => (p[1] - cy) / depth(p))) * distance;
    distance = most(
      points.map(
        (p) =>
          Math.max(Math.abs(p[0] - cx) / (tan * aspect * share), Math.abs(p[1] - cy) / (tan * share)) +
          p[2] -
          middle,
      ),
    );
  }
  const focus = CAMERA_PRESETS[config.camera.preset].focus;
  let target: [number, number, number] = [cx, cy, middle];
  if (focus) {
    const part = pkg.parts.find((p) => p.id === (focus.part === 'record' ? 'record0' : pkg.frontPart));
    const at = part && placed.get(part.id);
    if (part && at) {
      const [c, s] = [Math.cos(at.turn), Math.sin(at.turn)];
      const x = focus.x * part.blocks.x;
      target = turnPoint([at.x + c * x, at.y + focus.y * part.blocks.y, at.z - s * x], pose);
    }
  }
  return { target, distance };
}

/** Depth of the product at a point of the picture: of the part below it, or of the nearest edge beside the product. */
export function surfaceDepth(
  pkg: Package,
  config: GrooveframeConfig,
  pose: Pose,
  x: number,
  y: number,
): number {
  const placed = placeParts(pkg, config, pose);
  let [best, away] = [0, Number.POSITIVE_INFINITY];
  for (const part of pkg.parts) {
    const at = placed.get(part.id) as Placement;
    const { x: w, y: h, round, z } = part.blocks;
    const [c, s] = [Math.cos(at.turn), Math.sin(at.turn)];
    const point = (u: number, v: number) =>
      turnPoint([at.x + c * u + s * z, at.y + v, at.z - s * u + c * z], pose);
    const [o, a, b] = [point(0, 0), point(1, 0), point(0, 1)];
    const [ax, ay, bx, by] = [a[0] - o[0], a[1] - o[1], b[0] - o[0], b[1] - o[1]];
    // A part seen exactly from its edge has no point below; any large number then ends up on that edge.
    const flat = ax * by - ay * bx;
    const area = Math.abs(flat) < 1e-6 ? 1e-6 : flat;
    let u = ((x - o[0]) * by - (y - o[1]) * bx) / area;
    let v = ((y - o[1]) * ax - (x - o[0]) * ay) / area;
    if (round) {
      const shrink = Math.min(1, w / Math.max(Math.hypot(u, v), 1e-9));
      [u, v] = [u * shrink, v * shrink];
    } else [u, v] = [Math.min(Math.max(u, -w), w), Math.min(Math.max(v, -h), h)];
    const near = point(u, v);
    const gap = Math.hypot(near[0] - x, near[1] - y);
    if (gap < away - 0.01 || (gap < away + 0.01 && near[2] > best)) [best, away] = [near[2], gap];
  }
  return best;
}

/**
 * Where the camera stands. Pan moves it sideways. Zoom approaches the surface that is then in the middle of the picture:
 * on a tilted product the plane through its middle can lie far behind that surface, or in front of it.
 */
export function cameraPosition(
  pkg: Package,
  config: GrooveframeConfig,
  { target, distance }: Framing,
  wanted: Pose,
): [number, number, number] {
  const { pose } = possiblePose(config, wanted);
  const [x, y] = [target[0] - pose.panX, target[1] - pose.panY];
  const closer = Math.max(1 - 1 / pose.zoom, 0);
  const depth = closer > 0 ? surfaceDepth(pkg, config, pose, x, y) : target[2];
  return [x, y, target[2] + (depth - target[2]) * closer + distance / pose.zoom];
}

const EASE: Record<ClipConfig['ease'], (t: number) => number> = {
  linear: (t) => t,
  smooth: (t) => t * t * t * (t * (t * 6 - 15) + 10),
  in: (t) => t * t * t,
  out: (t) => 1 - (1 - t) ** 3,
  // Settles after one small overshoot and ends exactly at 1.
  spring: (t) => 1 - Math.exp(-6 * t) * Math.cos(5 * t) * (1 - t ** 4),
};

/** The pose at a time in seconds. Depends on nothing but its arguments, so an exported film matches the preview. */
export function poseAt(config: GrooveframeConfig, seconds: number): Pose {
  const base = basePose(config);
  const { duration, loop, clips } = config.animation;
  if (duration <= 0 || clips.length === 0) return base;
  const time = loop ? ((seconds % duration) + duration) % duration : Math.min(Math.max(seconds, 0), duration);
  const pose: Record<Exclude<keyof Pose, 'only'>, number> = { ...base };
  for (const target of new Set(clips.map((clip) => clip.target))) {
    const own = clips.filter((clip) => clip.target === target).sort((a, b) => a.start - b.start);
    const active = own.filter((clip) => clip.start <= time).at(-1);
    if (!active) {
      pose[target] = (own[0] as ClipConfig).from;
      continue;
    }
    const t = active.duration > 0 ? Math.min((time - active.start) / active.duration, 1) : 1;
    pose[target] = active.from + (active.to - active.from) * EASE[active.ease](t);
  }
  const share = (value: number) => Math.min(Math.max(value, 0), 1);
  return {
    ...pose,
    only: base.only,
    record: share(pose.record),
    inner: share(pose.inner),
    open: share(pose.open),
    explode: share(pose.explode),
    // The camera divides by it, and a clip or the swing of a spring may pass through nothing.
    zoom: Math.min(Math.max(pose.zoom, 0.1), 40),
  };
}
