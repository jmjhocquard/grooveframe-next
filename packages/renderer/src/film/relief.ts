import {
  AddEquation,
  BufferAttribute,
  BufferGeometry,
  CustomBlending,
  DoubleSide,
  GLSL3,
  HalfFloatType,
  LinearFilter,
  LinearMipmapLinearFilter,
  Mesh,
  NoBlending,
  OneFactor,
  OrthographicCamera,
  RawShaderMaterial,
  RedFormat,
  RGBAFormat,
  Scene,
  type Texture,
  UnsignedByteType,
  Vector2,
  Vector4,
  type WebGLRenderer,
  WebGLRenderTarget,
} from 'three';
import { noiseGlsl } from '../glsl/noise.js';

/** A place on a fold's line, and the distance there over which its flanks flatten out: x, y, width. */
export type CreasePoint = readonly [number, number, number];

/** One fold in the film. Lengths are millimetres on the unfolded surface. */
export interface Crease {
  /** The line of the crest, from one end to the other: at least two points, none twice in a row. */
  readonly path: readonly CreasePoint[];
  /** Slope beside the crest (rise over run), averaged over both flanks. It falls away continuously down both. */
  readonly slope: number;
  /** Uneven flanks: 0 is a symmetrical fold, 0.8 is a fold lying over to one side. */
  readonly lean: number;
  /** How much the slope varies along the fold. Its glint swells into beads and thins out between them. */
  readonly broken: number;
  /** Phase of that variation. */
  readonly phase: number;
  /** Share of the length over which the fold rises from nothing at its start, and sinks back at its end. 0 is an open end. */
  readonly taper: readonly [number, number];
  /** Milkiness of welded or doubled film, 0 to 1, over a flat band as wide as the fold. */
  readonly haze?: number;
}

export interface ReliefArea {
  /** Half-size of the unfolded surface, in millimetres. */
  readonly halfWidth: number;
  readonly halfHeight: number;
}

export interface ReliefOptions {
  readonly size: number;
  readonly creases: readonly Crease[];
  /** Slope of the broad, shallow waves left by uneven tension, and their length in millimetres. */
  readonly waves: { readonly slope: number; readonly length: number };
  /** Slope of the fine unevenness taken over from the board below, which breaks up broad reflections. */
  readonly texture: number;
  readonly seed: number;
}

export interface Relief {
  /**
   * Mean slope along x and y, and the mean of their squares. The mip chain of those four numbers holds the slope
   * variance at every scale, which the film shader turns into roughness (Olano and Baker, LEAN mapping, 2010).
   */
  readonly slopes: Texture;
  /** Red: milkiness of welds and doubled film. */
  readonly body: Texture;
  dispose(): void;
}

/** Draws a film's relief on the GPU. */
export function renderRelief(renderer: WebGLRenderer, area: ReliefArea, options: ReliefOptions): Relief {
  const aspect = area.halfHeight / area.halfWidth;
  const width = options.size;
  const height = Math.round(options.size * aspect);
  const half = new Vector2(area.halfWidth, area.halfHeight);
  const slopes = new WebGLRenderTarget(width, height, {
    type: HalfFloatType,
    format: RGBAFormat,
    depthBuffer: false,
    minFilter: LinearFilter,
    magFilter: LinearFilter,
  });
  const moments = new WebGLRenderTarget(width, height, {
    type: HalfFloatType,
    format: RGBAFormat,
    depthBuffer: false,
    generateMipmaps: true,
    minFilter: LinearMipmapLinearFilter,
    magFilter: LinearFilter,
    anisotropy: renderer.capabilities.getMaxAnisotropy(),
  });
  const body = new WebGLRenderTarget(width >> 1, height >> 1, {
    type: UnsignedByteType,
    format: RedFormat,
    depthBuffer: false,
    generateMipmaps: true,
    minFilter: LinearMipmapLinearFilter,
    magFilter: LinearFilter,
    anisotropy: 4,
  });

  const camera = new OrthographicCamera();
  const scene = new Scene();
  const waves = fullscreen(wavesFragment, {
    uHalf: { value: half },
    uWaves: { value: new Vector2(options.waves.slope, options.waves.length) },
    uTexture: { value: options.texture },
    uSeed: { value: options.seed % 4096 },
  });
  const strokes = creaseMesh(options.creases, half);
  scene.add(waves, strokes);
  strokes.renderOrder = 1;

  const previous = renderer.getRenderTarget();
  const autoClear = renderer.autoClear;
  renderer.autoClear = true;
  renderer.setRenderTarget(slopes);
  renderer.render(scene, camera);

  const resolve = fullscreen(momentsFragment, { uSlopes: { value: slopes.texture } });
  const resolveScene = new Scene();
  resolveScene.add(resolve);
  renderer.setRenderTarget(moments);
  renderer.render(resolveScene, camera);
  const bodyPass = fullscreen(bodyFragment, { uSlopes: { value: slopes.texture } });
  const bodyScene = new Scene();
  bodyScene.add(bodyPass);
  renderer.setRenderTarget(body);
  renderer.render(bodyScene, camera);
  renderer.setRenderTarget(previous);
  renderer.autoClear = autoClear;

  for (const mesh of [waves, strokes, resolve, bodyPass]) {
    mesh.geometry.dispose();
    (mesh.material as RawShaderMaterial).dispose();
  }
  slopes.dispose();
  return {
    slopes: moments.texture,
    body: body.texture,
    dispose() {
      moments.dispose();
      body.dispose();
    },
  };
}

function fullscreen(fragmentShader: string, uniforms: Record<string, { value: unknown }>): Mesh {
  const geometry = new BufferGeometry();
  geometry.setAttribute(
    'position',
    new BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3),
  );
  const material = new RawShaderMaterial({
    glslVersion: GLSL3,
    vertexShader: /* glsl */ `
      in vec3 position;
      out vec2 vUv;
      void main() { vUv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }`,
    fragmentShader,
    uniforms,
    depthTest: false,
    depthWrite: false,
    blending: NoBlending,
  });
  const mesh = new Mesh(geometry, material);
  mesh.frustumCulled = false;
  return mesh;
}

/** One ribbon per fold, wide enough for both flanks. */
function creaseMesh(creases: readonly Crease[], half: Vector2): Mesh {
  const points = creases.reduce((sum, { path }) => sum + path.length, 0);
  const place = new Float32Array(points * 2 * 2);
  const across = new Float32Array(points * 2 * 4);
  const run = new Float32Array(points * 2 * 2);
  const shape = new Float32Array(points * 2 * 4);
  const ends = new Float32Array(points * 2 * 3);
  const index = new Uint32Array((points - creases.length) * 6);
  let vertex = 0;
  let corner = 0;
  for (const { path, slope, lean, broken, phase, haze = 0, taper } of creases) {
    const at = runs(path);
    const length = at[at.length - 1] as number;
    path.forEach(([x, y, width], i) => {
      const [bx, by] = path[Math.max(i - 1, 0)] as CreasePoint;
      const [ax, ay] = path[Math.min(i + 1, path.length - 1)] as CreasePoint;
      const size = Math.hypot(ax - bx, ay - by) || 1;
      const [dx, dy] = [(ax - bx) / size, (ay - by) / size];
      const reach = 6 * width;
      for (const sign of [-1, 1]) {
        place.set([x - dy * sign * reach, y + dx * sign * reach], vertex * 2);
        across.set([dx, dy, at[i] as number, sign * reach], vertex * 4);
        run.set([width, length], vertex * 2);
        shape.set([slope, lean, broken, phase], vertex * 4);
        ends.set([taper[0] * length, taper[1] * length, haze], vertex * 3);
        vertex++;
      }
      if (i === 0) return;
      const v = vertex - 4;
      index.set([v, v + 1, v + 2, v + 1, v + 3, v + 2], corner);
      corner += 6;
    });
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('aPlace', new BufferAttribute(place, 2));
  geometry.setAttribute('aAcross', new BufferAttribute(across, 4));
  geometry.setAttribute('aRun', new BufferAttribute(run, 2));
  geometry.setAttribute('aShape', new BufferAttribute(shape, 4));
  geometry.setAttribute('aEnds', new BufferAttribute(ends, 3));
  geometry.setIndex(new BufferAttribute(index, 1));
  const material = new RawShaderMaterial({
    glslVersion: GLSL3,
    vertexShader: creaseVertex,
    fragmentShader: creaseFragment,
    uniforms: { uHalf: { value: half } },
    depthTest: false,
    depthWrite: false,
    side: DoubleSide,
    transparent: true,
    blending: CustomBlending,
    blendEquation: AddEquation,
    blendSrc: OneFactor,
    blendDst: OneFactor,
  });
  const mesh = new Mesh(geometry, material);
  mesh.frustumCulled = false;
  return mesh;
}

/** Distance covered along a path at each of its points. */
export function runs(path: readonly CreasePoint[]): number[] {
  let length = 0;
  return path.map(([x, y], i) => {
    const before = path[i - 1];
    if (before) length += Math.hypot(x - before[0], y - before[1]);
    return length;
  });
}

const wavesFragment = /* glsl */ `
precision highp float;
precision highp sampler2D;
precision highp int;
in vec2 vUv;
out vec4 slope;
uniform vec2 uHalf;
uniform vec2 uWaves;
uniform float uTexture;
uniform int uSeed;
${noiseGlsl}
void main() {
  vec2 p = (vUv * 2.0 - 1.0) * uHalf;
  vec2 s = vec2(0.0);
  float wave = uWaves.y;
  float amount = uWaves.x;
  mat2 turn = mat2(0.8, 0.6, -0.6, 0.8);
  mat2 m = mat2(1.0);
  for (int i = 0; i < 2; i++) {
    s += amount * (transpose(m) * rippleGrad(m * p / wave, uint(uSeed + i * 17)).yz) * 0.5;
    wave *= 0.45;
    amount *= 0.55;
    m = turn * m;
  }
  // The board's own surface shows through, softened by the film that spans it: long, shallow ripples and little grain.
  float size = 2.6;
  float share = uTexture;
  mat2 other = mat2(1.0);
  for (int i = 0; i < 4; i++) {
    other = mat2(0.7374, 0.6755, -0.6755, 0.7374) * other;
    s += share * 0.45 * (transpose(other) * rippleGrad(other * p / size, uint(uSeed + 101 + i * 29)).yz);
    size *= 2.6;
    share *= 1.05;
  }
  slope = vec4(s, 0.0, 0.0);
}`;

const momentsFragment = /* glsl */ `
precision highp float;
precision highp sampler2D;
out vec4 moments;
uniform sampler2D uSlopes;
void main() {
  // Averaged over a small tent, so that a crest no wider than a texel still gives an unbroken line.
  ivec2 at = ivec2(gl_FragCoord.xy), last = textureSize(uSlopes, 0) - 1;
  vec4 sum = vec4(0.0);
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    vec2 s = texelFetch(uSlopes, clamp(at + ivec2(x, y), ivec2(0), last), 0).xy;
    // Where folds pile up, the sheet lies over instead of standing ever steeper.
    s /= 1.0 + 0.45 * length(s);
    sum += vec4(s, s * s) * float((2 - abs(x)) * (2 - abs(y)));
  }
  moments = sum / 16.0;
}`;

const bodyFragment = /* glsl */ `
precision highp float;
precision highp sampler2D;
in vec2 vUv;
out vec4 body;
uniform sampler2D uSlopes;
void main() { body = vec4(clamp(texture(uSlopes, vUv).z, 0.0, 1.0), 0.0, 0.0, 1.0); }`;

const creaseVertex = /* glsl */ `
precision highp float;
precision highp sampler2D;
in vec2 aPlace;
in vec4 aAcross;
in vec2 aRun;
in vec4 aShape;
in vec3 aEnds;
uniform vec2 uHalf;
out vec2 vAt;
out vec2 vAlong;
out float vWidth;
flat out float vLength;
flat out vec4 vShape;
flat out vec3 vEnds;
void main() {
  vAlong = aAcross.xy;
  vAt = aAcross.zw;
  vWidth = aRun.x;
  vLength = aRun.y;
  vShape = aShape;
  vEnds = aEnds;
  gl_Position = vec4(aPlace / uHalf, 0.0, 1.0);
}`;

const creaseFragment = /* glsl */ `
precision highp float;
precision highp sampler2D;
precision highp int;
// Distance along the fold and beside its line, in millimetres.
in vec2 vAt;
in vec2 vAlong;
in float vWidth;
flat in float vLength;
// Slope, lean, unevenness, phase.
flat in vec4 vShape;
// Lengths over which the fold rises and sinks, and its milkiness.
flat in vec3 vEnds;
out vec4 slope;
${noiseGlsl}
float ends(float at) {
  // An open end has full height to the last point and beyond: a drop there would show as a tick across the fold.
  float rise = vEnds.x > 0.0 ? smoothstep(0.0, vEnds.x, at) : 1.0;
  return vEnds.y > 0.0 ? rise * smoothstep(0.0, vEnds.y, vLength - at) : rise;
}
// Strength along the fold. It varies but never reaches zero before the ends, so a fold stays one continuous ridge.
float strength(float at) {
  float phase = vShape.w;
  // Slow changes only: quick ones cut the glint into beads.
  float n = noiseGrad(vec2(at / 8.0 + phase * 97.0, phase * 31.0), 5u).x;
  float n2 = noiseGrad(vec2(at / 21.0 + phase * 53.0, phase * 71.0), 9u).x;
  return ends(at) * exp(vShape.z * (0.6 * n + 0.9 * n2));
}
float wander(float at, float w) {
  float phase = vShape.w;
  // Wide folds are stiffer than narrow ones and turn more slowly.
  float stiff = 1.0 + 2.5 * w * w;
  return w * (1.1 * noiseGrad(vec2(at / (14.0 * stiff) + phase * 11.0, phase * 7.0), 3u).x
            + 0.15 * noiseGrad(vec2(at / (5.0 * stiff) + phase * 41.0, phase * 13.0), 7u).x);
}
// A pressed fold: steepest beside its crest, then flattening out over a distance w. Every slope between the steepest
// and zero occurs on each flank, so wherever a light is, some line along the flank mirrors it.
float ridge(float at, float x) {
  float full = vWidth;
  // A fold that sinks into the sheet also narrows, so it ends in a point.
  float w = full * (0.35 + 0.65 * ends(at));
  float u = x - wander(at, full);
  float side = w * (u > 0.0 ? 1.0 + vShape.y * 0.7 : 1.0 - vShape.y * 0.7);
  float crest = 0.06 + 0.15 * w + 0.3 * w * w;
  float d = sqrt(u * u + crest * crest) - crest;
  float edge = clamp(1.0 - x * x / (36.0 * full * full), 0.0, 1.0);
  // Both flanks start from one height: a step at the crest would show as dots wherever a texel falls on it. A leaning
  // fold is steeper on its narrow side and flatter on its broad one; the factor keeps their mean at the given slope.
  float height = w * (1.0 - 0.49 * vShape.y * vShape.y);
  return vShape.x * height * exp(-d / side) * edge * edge * strength(at);
}
void main() {
  float at = vAt.x, x = vAt.y;
  float e = 0.02;
  float dx = (ridge(at, x + e) - ridge(at, x - e)) / (2.0 * e);
  float ds = (ridge(at + e, x) - ridge(at - e, x)) / (2.0 * e);
  vec2 dir = normalize(vAlong);
  float band = 1.0 - smoothstep(0.7, 1.0, abs(x - wander(at, vWidth)) / vWidth);
  float haze = vEnds.z * band * ends(at) * clamp(0.75 + 0.5 * noiseGrad(vec2(at / 2.1, x / 0.8 + vShape.w * 50.0), 21u).x, 0.0, 1.0);
  slope = vec4(dir * ds + vec2(-dir.y, dir.x) * dx, haze, 0.0);
}`;

export const reliefTransform = (area: ReliefArea) =>
  new Vector4(0.5 / area.halfWidth, 0.5 / area.halfHeight, 0.5, 0.5);
