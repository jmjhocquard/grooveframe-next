import {
  type Artwork,
  type ArtworkSlot,
  artworkOf,
  type Bow,
  basePose,
  buildPackage,
  cameraPosition,
  createRandom,
  type Framing,
  frame,
  type GrooveframeConfig,
  grooveMap,
  halfSlab,
  halfSlabWrap,
  idleSettings,
  type MeshData,
  outline,
  type Package,
  type Placement,
  type Pose,
  parseConfig,
  placeParts,
  posesOf,
  possiblePose,
  recordDimensions,
  type StickerConfig,
  type Surface,
  turnToBack,
  VINYL_PATTERNS,
} from '@grooveframe/core/internal';
import {
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  CustomBlending,
  DataTexture,
  GLSL3,
  Group,
  Matrix3,
  Mesh,
  OneFactor,
  OneMinusSrcAlphaFactor,
  PerspectiveCamera,
  PlaneGeometry,
  RawShaderMaterial,
  Raycaster,
  Scene,
  SRGBColorSpace,
  SrcColorFactor,
  type Texture,
  Vector2,
  Vector3,
  Vector4,
  ZeroFactor,
} from 'three';
import { dieCutOutline, maskTexture } from './assets.js';
import { creaseField } from './film/creases.js';
import { type Relief, reliefTransform, renderRelief } from './film/relief.js';
import { MAX_OCCLUDERS } from './glsl/studio.js';
import {
  filmFragment,
  groundFragment,
  printFragment,
  stickerFragment,
  surfaceVertex,
} from './glsl/surface.js';
import { MAX_VINYL_COLORS, vinylFragment } from './glsl/vinyl.js';
import { grooveTextures } from './grooves.js';
import { type BehindUniforms, behindUniforms, type Layer, type RenderHost } from './host.js';
import { SceneImages } from './images.js';
import { linearColor, studioFor } from './lightings.js';
import { applyStudio, createStudioUniforms } from './studio.js';

type Uniforms = Record<string, { value: unknown }>;

/** Something worth telling the site's owner. The scene is still shown. */
export interface SceneNote {
  /** `setting` is a setting that does nothing here. */
  readonly kind: 'image' | 'pose' | 'package' | 'setting';
  readonly message: string;
}

/** One thing that lies under a point of the picture, with the place in millimetres from its own centre, right and up. */
export type PartHit = { readonly x: number; readonly y: number } & (
  | { readonly part: 'print'; readonly slot: ArtworkSlot; readonly record?: number }
  | { readonly part: 'vinyl'; readonly record: number; readonly side: 'A' | 'B' }
  | { readonly part: 'sticker'; readonly sticker: number }
  | { readonly part: 'board' }
);

/** What a surface is at a place on it. The face and half of the spine are one mesh. */
export function partOf(surface: Surface, x: number, y: number): PartHit {
  if (surface.kind === 'vinyl')
    return { part: 'vinyl', record: surface.record, side: surface.side > 0 ? 'A' : 'B', x, y };
  if (surface.kind === 'board') return { part: 'board', x, y };
  if (surface.kind === 'label') return { part: 'print', slot: surface.slot, record: surface.record, x, y };
  const { spine, seam } = surface;
  if (seam) {
    // The strip in the fold carries both inside pictures, which meet in its middle.
    return {
      part: 'print',
      slot: x > 0 ? 'insideRight' : 'insideLeft',
      x: x + (x > 0 ? -seam : seam) / 2,
      y,
    };
  }
  const past = spine ? x * spine.half - spine.fold : 0;
  if (spine && past > 0) return { part: 'print', slot: 'spine', x: spine.half * (past - spine.depth / 2), y };
  return {
    part: 'print',
    slot: surface.slot,
    ...(surface.record !== undefined && { record: surface.record }),
    x: x - (surface.picture?.shift ?? 0),
    y,
  };
}

/** The patch that carries a sticker is larger than the sticker. */
export function insideSticker(
  { shape, width, height, radius }: StickerConfig,
  x: number,
  y: number,
): boolean {
  if (shape === 'circle') return Math.hypot(x, y) <= width / 2;
  const [w, h] = [width / 2, height / 2];
  const r = shape === 'rectangle' ? Math.min(radius, w, h) : 0;
  const [dx, dy] = [Math.abs(x) - w + r, Math.abs(y) - h + r];
  return Math.hypot(Math.max(dx, 0), Math.max(dy, 0)) + Math.min(Math.max(dx, dy), 0) <= r;
}

/** The configuration allows this many. */
const MAX_RECORDS = 4;

const vec3 = (hex: string) => new Vector3(...linearColor(hex));

const FINISH: Record<
  GrooveframeConfig['packaging']['finish'],
  { rough: number; grain: [number, number, number]; absorb: number }
> = {
  uncoated: { rough: 0.55, grain: [0.05, 0.5, 0], absorb: 0.075 },
  matte: { rough: 0.4, grain: [0.012, 0.6, 0], absorb: 0 },
  satin: { rough: 0.11, grain: [0.008, 0.7, 0], absorb: 0 },
  gloss: { rough: 0.004, grain: [0.0011, 19, -1], absorb: 0 },
  textured: { rough: 0.3, grain: [0.12, 0.3, 0], absorb: 0.03 },
  // Embossed through a satin film.
  linen: { rough: 0.15, grain: [0.3, 0.46, 1], absorb: 0.01 },
};

/**
 * Turns millimetres on a surface into image coordinates. `size` is the image in pixels; row 0 of the texture is the
 * top of the image.
 */
export function artworkMatrix(
  area: readonly [number, number],
  size: readonly [number, number],
  art: Pick<Artwork, 'fit' | 'zoom' | 'x' | 'y' | 'rotation'>,
): Matrix3 {
  const angle = (art.rotation * Math.PI) / 180;
  const [c, s] = [Math.cos(angle), Math.sin(angle)];
  // The room the turned image has to fill.
  const room = [
    Math.abs(c) * area[0] + Math.abs(s) * area[1],
    Math.abs(s) * area[0] + Math.abs(c) * area[1],
  ] as const;
  const ratios = [room[0] / size[0], room[1] / size[1]] as const;
  const scale = art.fit === 'cover' ? Math.max(...ratios) : art.fit === 'contain' ? Math.min(...ratios) : 0;
  const w = (scale ? size[0] * scale : room[0]) * art.zoom;
  const h = (scale ? size[1] * scale : room[1]) * art.zoom;
  const [ox, oy] = [art.x * area[0], art.y * area[1]];
  // q = turn(-angle) (p - o); u = q.x / w + 0.5; v = 0.5 - q.y / h
  return new Matrix3().set(
    c / w,
    s / w,
    -(c * ox + s * oy) / w + 0.5,
    s / h,
    -c / h,
    -(s * ox - c * oy) / h + 0.5,
    0,
    0,
    1,
  );
}

/** The mapping of a picture seen from a surface whose middle lies `by` millimetres to the right of the picture's. */
export const shifted = (picture: Matrix3, by: number): Matrix3 =>
  picture.clone().multiply(new Matrix3().set(1, 0, by, 0, 1, 0, 0, 0, 1));

const PLAIN: Artwork = { src: '', fit: 'cover', zoom: 1, x: 0, y: 0, rotation: 0, background: '#ffffff' };

function geometry(mesh: MeshData): BufferGeometry {
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(mesh.position, 3));
  g.setAttribute('normal', new BufferAttribute(mesh.normal, 3));
  g.setAttribute('tangent', new BufferAttribute(mesh.tangent, 4));
  g.setAttribute('uv', new BufferAttribute(mesh.uv, 2));
  g.setIndex(new BufferAttribute(mesh.index, 1));
  return g;
}

function blank(): DataTexture {
  const texture = new DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
  texture.needsUpdate = true;
  return texture;
}

const overlay = {
  transparent: true,
  depthWrite: false,
  blending: CustomBlending,
  blendSrc: OneFactor,
  blendDst: OneMinusSrcAlphaFactor,
} as const;

/** A configured package as a three.js scene. It knows nothing of the page: no canvas, no events. */
export class ProductScene {
  readonly scene = new Scene();
  readonly camera = new PerspectiveCamera(20, 1, 1, 10000);
  config: GrooveframeConfig;
  package!: Package;
  notes: readonly SceneNote[] = [];
  readonly #host: RenderHost;
  readonly #studio = createStudioUniforms();
  readonly #reliefBias = { value: 0.5 };
  readonly #level = { value: 0 };
  readonly #lens = { value: new Vector2(1, 1) };
  /** Turned by pitch, then by yaw. */
  readonly #stage = new Group();
  readonly #product = new Group();
  readonly #parts = new Map<string, Group>();
  readonly #blank = blank();
  readonly #images: SceneImages;
  readonly #film = new Group();
  readonly #ground: Mesh;
  /** What each group of objects was last built from. */
  readonly #keys: Record<string, string> = {};
  readonly #trash: Record<string, (() => void)[]> = {};
  /** What stands behind each record, for clear vinyl. Filled in by the host before a frame. */
  readonly #seen = Array.from({ length: MAX_RECORDS }, () => behindUniforms());
  #layers: readonly Layer[] = [];
  #masks: ReturnType<typeof maskTexture> | undefined;
  /** Materials that have been replaced, but may still hold the only users of their shaders. */
  readonly #replaced: RawShaderMaterial[] = [];
  /** Counts up whenever materials are made. */
  version = 0;

  constructor(host: RenderHost, config: GrooveframeConfig = parseConfig().config) {
    this.#host = host;
    this.#images = new SceneImages(host.textures);
    this.config = config;
    this.scene.matrixWorldAutoUpdate = false;
    this.scene.add(this.#stage);
    this.#stage.add(this.#product);
    this.#product.add(this.#film);
    const plane = new PlaneGeometry(6000, 6000);
    // As on every surface, uv is in millimetres.
    const [at, uv] = [plane.getAttribute('position'), plane.getAttribute('uv')];
    for (let i = 0; i < 4; i++) uv.setXY(i, at.getX(i), at.getY(i));
    const tangent = new Float32Array(16);
    for (let i = 0; i < 4; i++) tangent.set([1, 0, 0, 1], i * 4);
    plane.setAttribute('tangent', new BufferAttribute(tangent, 4));
    this.#ground = new Mesh(
      plane,
      this.#material(
        groundFragment,
        {
          uShadow: { value: 1 },
          uBackdrop: this.#level,
          uReach: { value: 315 },
          uLens: this.#lens,
          uSelf: { value: 0 },
        },
        overlay,
      ),
    );
    this.#ground.renderOrder = -1;
    this.#stage.add(this.#ground);
  }

  #material(fragmentShader: string, uniforms: Uniforms, extra: object = {}): RawShaderMaterial {
    this.version++;
    return new RawShaderMaterial({
      glslVersion: GLSL3,
      vertexShader: surfaceVertex,
      fragmentShader,
      uniforms: { ...this.#studio, ...uniforms },
      ...extra,
    });
  }

  /** Runs `build` only when what it depends on has changed, after clearing what it made before. */
  #stageOf(name: string, depends: unknown, build: (discard: (free: () => void) => void) => void): void {
    const key = JSON.stringify(depends);
    if (this.#keys[name] === key) return;
    this.#clear(name);
    this.#keys[name] = key;
    const trash: (() => void)[] = [];
    this.#trash[name] = trash;
    build((free) => trash.push(free));
  }

  #clear(name: string): void {
    for (const free of this.#trash[name] ?? []) free();
    delete this.#trash[name];
    delete this.#keys[name];
  }

  /** Every image a configuration refers to. */
  static images(config: GrooveframeConfig): string[] {
    const { spotGloss, foil, emboss } = config.packaging;
    const all = [
      ...[config, ...config.records].flatMap(({ artwork }) => Object.values(artwork).map((art) => art?.src)),
      ...config.stickers.map((sticker) => sticker.src),
      spotGloss,
      foil,
      emboss,
    ];
    return [...new Set(all.filter((src): src is string => Boolean(src)))];
  }

  /**
   * Shows a configuration. What is ready appears at once; the promise resolves when every image has loaded or failed.
   * `changed` is called whenever there is something new to draw.
   */
  async apply(config: GrooveframeConfig, changed: () => void): Promise<void> {
    this.config = config;
    const update = () => {
      this.#build();
      changed();
    };
    const settled = this.#images.want(ProductScene.images(config), update);
    update();
    await settled;
  }

  /** The image for a place, which has a name of its own so that it can keep its old image while the new one loads. */
  #image(place: string, src: string | undefined): Texture | undefined {
    return this.#images.at(place, src);
  }

  /** What the shaders of all objects are made from. Two materials of the same kind share one program. */
  kinds(): Set<string> {
    const found = new Set<string>();
    this.scene.traverse((object) => {
      const material = (object as Mesh).material as RawShaderMaterial | undefined;
      if (material) found.add(`${JSON.stringify(material.defines ?? {})}${material.fragmentShader}`);
    });
    return found;
  }

  /**
   * Lets go of replaced materials. A program is destroyed with its last material, so this must wait until the new ones
   * have been drawn; otherwise every change would compile the same shaders again.
   */
  tidy(): void {
    for (const material of this.#replaced.splice(0)) material.dispose();
  }

  #build(): void {
    const { config } = this;
    const { packaging } = config;
    const wanted = ProductScene.images(config);
    const loaded = this.#images.state(wanted);
    applyStudio(this.#studio, studioFor(config));
    this.#studio.uReflections.value = config.lighting.reflections;
    // A record without packaging has nothing to wrap.
    const sealed = config.film.enabled && packaging.type !== 'none';
    this.#stageOf(
      'parts',
      [
        config.size,
        config.seed,
        packaging.type,
        packaging.spine,
        packaging.boardThickness,
        config.inner.type,
        config.records.map((r) => [r.weight, r.largeHole]),
        sealed,
      ],
      (discard) => {
        this.package = buildPackage(config);
        for (const part of this.package.parts) {
          const group = new Group();
          for (const { mesh, surface } of part.surfaces) {
            const g = geometry(mesh);
            discard(() => g.dispose());
            const object = new Mesh(g);
            object.userData['surface'] = surface;
            object.frustumCulled = false;
            group.add(object);
          }
          this.#parts.set(part.id, group);
          this.#product.add(group);
        }
        discard(() => {
          for (const group of this.#parts.values()) group.removeFromParent();
          this.#parts.clear();
          // Everything that hangs on the parts goes with them.
          for (const name of ['materials', 'film', 'stickers']) this.#clear(name);
        });
      },
    );
    const { spotGloss, foil, emboss } = packaging;
    const sheet = (this.#image('front/', config.artwork.front?.src)?.image ?? this.package) as {
      width: number;
      height: number;
    };
    this.#stageOf(
      'masks',
      [
        ['spotGloss', 'foil', 'emboss'].map((name) => this.#image(name, packaging[name as 'foil'])?.id),
        sheet.width / sheet.height,
      ],
      (discard) => {
        const masks = [
          this.#image('spotGloss', spotGloss),
          this.#image('foil', foil),
          this.#image('emboss', emboss),
        ];
        this.#masks = undefined;
        if (!masks.some(Boolean)) return;
        // Drawn for the same sheet as the cover, so they take its shape here and its cropping on the package.
        const made = maskTexture(
          masks.map((mask) => mask?.image as CanvasImageSource | undefined),
          sheet.width / sheet.height,
        );
        this.#masks = made;
        discard(() => made.texture.dispose());
      },
    );
    this.#stageOf(
      'materials',
      [config.artwork, config.records, packaging, config.inner, config.seed, loaded],
      (discard) => {
        this.#dress(discard);
      },
    );
    this.#stageOf(
      'film',
      [config.film, config.seed, this.package.width, this.package.depth, this.package.height],
      (discard) => {
        if (sealed) this.#wrap(discard);
        else this.#unwrap();
      },
    );
    this.#stageOf('stickers', [config.stickers, sealed, loaded], (discard) => {
      for (const [i, sticker] of config.stickers.entries()) this.#stick(sticker, i, discard);
    });
    const { ground, shadow } = config.background;
    this.#ground.visible = ground !== 'none';
    ((this.#ground.material as RawShaderMaterial).uniforms as Uniforms)['uShadow'] = { value: shadow };
    ((this.#ground.material as RawShaderMaterial).uniforms as Uniforms)['uReach'] = {
      value: Math.max(this.package.width, this.package.height),
    };
    this.notes = [
      ...this.#images.failures(wanted).map((message) => ({ kind: 'image' as const, message })),
      ...idleSettings(config).map((message) => ({ kind: 'setting' as const, message })),
      ...this.package.notes.map((message) => ({ kind: 'package' as const, message })),
    ];
  }

  /** Uniforms of an artwork slot on a surface of a given size. `record` is the one it belongs to, if any. */
  #artwork(slot: ArtworkSlot, area: readonly [number, number], fallback: string, record?: number): Uniforms {
    const art = artworkOf(this.config, slot, record);
    const texture = this.#image(`${slot}/${record ?? ''}`, art?.src);
    const image = texture?.image as { width: number; height: number } | undefined;
    return {
      uArea: { value: new Vector2(...area) },
      uArtwork: { value: texture ?? this.#blank },
      uHasArtwork: { value: texture ? 1 : 0 },
      uArtworkMatrix: {
        value: image ? artworkMatrix(area, [image.width, image.height], art ?? PLAIN) : new Matrix3(),
      },
      uBlank: { value: vec3(texture && art ? art.background : fallback) },
    };
  }

  #paper(extra: Uniforms): Uniforms {
    return {
      uSpineArtwork: { value: this.#blank },
      uSpineMatrix: { value: new Matrix3() },
      // three's Vector4 starts with w = 1, which would mean "has artwork".
      uSpine: { value: new Vector4(0, 0, 0, 0) },
      uSpineBlank: { value: new Vector3() },
      uStock: { value: vec3(this.config.packaging.boardColor) },
      uJoined: { value: 0 },
      uIor: { value: 1.5 },
      uRoughness: { value: 0.5 },
      uGrain: { value: new Vector3(0.03, 0.6, 0) },
      uWear: { value: 0 },
      uMasks: { value: this.#blank },
      uMaskMatrix: { value: new Matrix3() },
      uHasMasks: { value: new Vector3() },
      uFoil: { value: new Vector3() },
      uEmboss: { value: 0 },
      uAbsorb: { value: 0 },
      ...extra,
    };
  }

  #dress(discard: (free: () => void) => void): void {
    const { config } = this;
    const { packaging } = config;
    const finish = FINISH[packaging.finish];
    const { width, height } = this.package;
    const masks = [packaging.spotGloss, packaging.foil, packaging.emboss].map((src, i) =>
      this.#image(['spotGloss', 'foil', 'emboss'][i] as string, src),
    );
    const maskMap = this.#masks;
    const grooves = config.records.map((record, i) => {
      const options = { size: config.size, weight: record.weight, largeHole: record.largeHole } as const;
      const map = grooveMap(options, `${config.seed}/${i}`, record.tracks || undefined);
      const textures = grooveTextures(map);
      discard(() => textures.dispose());
      return { map, textures, dimensions: recordDimensions(options) };
    });

    this.package.parts.forEach((part, index) => {
      const uSelf = this.#selfOf(index);
      const group = this.#parts.get(part.id) as Group;
      for (const child of [...group.children]) {
        const mesh = child as Mesh;
        const surface = mesh.userData['surface'] as Surface | undefined;
        if (!surface) continue;
        const use = (material: RawShaderMaterial) => {
          discard(() => this.#replaced.push(material));
          return material;
        };
        if (surface.kind === 'board') {
          const inner = part.id.startsWith('inner');
          mesh.material = use(
            this.#material(printFragment, {
              ...this.#paper({}),
              ...this.#artwork('front', [1e6, 1e6], inner ? config.inner.color : packaging.boardColor),
              uHasArtwork: { value: 0 },
              uBlank: { value: vec3(inner ? config.inner.color : packaging.boardColor) },
              uSelf,
            }),
          );
        } else if (surface.kind === 'print' || surface.kind === 'paper') {
          const outer = surface.kind === 'print';
          const extra: Uniforms = {
            uJoined: { value: surface.slot === 'insideLeft' ? 1 : surface.slot === 'insideRight' ? -1 : 0 },
            uRoughness: { value: outer ? finish.rough : 0.5 },
            uGrain: { value: new Vector3(...(outer ? finish.grain : FINISH.uncoated.grain)) },
            uAbsorb: { value: outer ? finish.absorb : 0.06 },
            uWear: { value: outer ? packaging.wear : packaging.wear * 0.4 },
            uSelf,
          };
          if (surface.spine) {
            const { fold, depth, half } = surface.spine;
            const arc = 2 * (width / 2 - fold);
            const unfolded = depth - arc + (Math.PI / 2) * arc;
            const art = config.artwork.spine;
            const texture = this.#image('spine/', art?.src);
            extra['uSpine'] = {
              value: new Vector4(fold, unfolded, half, texture || !config.artwork[surface.slot] ? 1 : 0),
            };
            extra['uSpineBlank'] = { value: vec3(texture && art ? art.background : packaging.printColor) };
            if (texture && art) {
              extra['uSpineArtwork'] = { value: texture };
              extra['uSpineMatrix'] = { value: this.#spineMatrix(texture, [unfolded, height], art) };
            } else {
              const none = this.#clearImage();
              extra['uSpineArtwork'] = { value: none };
            }
          }
          if (maskMap && surface.slot === 'front') {
            extra['uMasks'] = { value: maskMap.texture };
            const { clean } = maskMap;
            extra['uHasMasks'] = {
              value: new Vector3(...masks.map((mask, i) => (mask ? (clean[i] ? 2 : 1) : 0))),
            };
            extra['uFoil'] = { value: vec3(packaging.foilColor) };
            extra['uEmboss'] = { value: packaging.embossDepth };
          }
          const art = this.#artwork(
            surface.slot,
            surface.picture ? [surface.picture.width, surface.area[1]] : surface.area,
            outer ? packaging.printColor : config.inner.color,
            surface.record,
          );
          if (surface.picture) {
            art['uArtworkMatrix'] = {
              value: shifted(art['uArtworkMatrix']?.value as Matrix3, -surface.picture.shift),
            };
            // The picture reaches over the fold; the panel and its edges do not.
            art['uArea'] = { value: new Vector2(...surface.area) };
          }
          if (maskMap && surface.slot === 'front')
            extra['uMaskMatrix'] = art['uHasArtwork']?.value
              ? (art['uArtworkMatrix'] as { value: unknown })
              : { value: artworkMatrix(surface.area, [width, height], PLAIN) };
          if (surface.slot === 'spine') {
            const spine = config.artwork.spine;
            const texture = this.#image('spine/', spine?.src);
            if (texture && spine)
              art['uArtworkMatrix'] = { value: this.#spineMatrix(texture, surface.area, spine) };
          }
          if (surface.seam) Object.assign(extra, this.#acrossSeam(surface.seam, surface.area[1], art));
          mesh.material = use(this.#material(printFragment, { ...this.#paper(extra), ...art }));
        } else if (surface.kind === 'label') {
          const record = config.records[surface.record];
          const disc = surface.slot === 'labelA' ? 'discA' : 'discB';
          // A picture disc has no paper label: its picture runs on to the hole, under the same clear plastic.
          const whole =
            record?.pattern === 'picture' &&
            !artworkOf(config, surface.slot, surface.record) &&
            this.#image(`${disc}/${surface.record}`, artworkOf(config, disc, surface.record)?.src);
          const across = (whole ? recordDimensions({ size: config.size }).radius : surface.radius) * 2;
          const own = this.#artwork(
            whole ? disc : surface.slot,
            [across, across],
            record?.labelColor ?? '#e8dcc0',
            surface.record,
          );
          mesh.material = use(
            this.#material(printFragment, {
              ...this.#paper({
                uRoughness: { value: whole ? 0.06 : 0.36 },
                uIor: { value: 1.45 },
                uGrain: { value: new Vector3(0.05, 0.36, 0) },
                uAbsorb: { value: whole ? 0 : 0.07 },
              }),
              ...own,
              uSelf,
            }),
          );
        } else if (surface.kind === 'vinyl') {
          this.#press(mesh, surface, grooves[surface.record] as (typeof grooves)[number], uSelf, discard);
        }
      }
    });
  }

  /** Joins the two inside pictures over the strip between them. */
  #acrossSeam(picture: number, height: number, left: Uniforms): Uniforms {
    const right = this.#artwork('insideRight', [picture, height], this.config.packaging.printColor);
    const own = this.#artwork('insideLeft', [picture, height], this.config.packaging.printColor);
    left['uArtworkMatrix'] = { value: shifted(own['uArtworkMatrix']?.value as Matrix3, picture / 2) };
    return {
      uSpine: { value: new Vector4(0, 0, 1, 2) },
      uSpineArtwork: right['uHasArtwork']?.value
        ? (right['uArtwork'] as { value: unknown })
        : { value: this.#clearImage() },
      uSpineMatrix: { value: shifted(right['uArtworkMatrix']?.value as Matrix3, -picture / 2) },
      uSpineBlank: right['uBlank'] as { value: unknown },
    };
  }

  #nothing?: DataTexture;
  #clearImage(): DataTexture {
    if (!this.#nothing) {
      this.#nothing = new DataTexture(new Uint8Array([255, 255, 255, 0]), 1, 1);
      this.#nothing.needsUpdate = true;
    }
    return this.#nothing;
  }

  /** Spine images are usually drawn lying down; they are stood up to read from top to bottom. */
  #spineMatrix(texture: Texture, area: readonly [number, number], art: Artwork): Matrix3 {
    const { width, height } = texture.image as { width: number; height: number };
    const lying = width > height;
    return artworkMatrix(area, [width, height], lying ? { ...art, rotation: art.rotation - 90 } : art);
  }

  #press(
    mesh: Mesh,
    surface: Extract<Surface, { kind: 'vinyl' }>,
    {
      map,
      textures,
      dimensions,
    }: {
      map: ReturnType<typeof grooveMap>;
      textures: ReturnType<typeof grooveTextures>;
      dimensions: ReturnType<typeof recordDimensions>;
    },
    uSelf: { value: number },
    discard: (free: () => void) => void,
  ): void {
    const { config } = this;
    const record = config.records[surface.record] as GrooveframeConfig['records'][number];
    const colors = record.colors.length ? record.colors : [{ color: '#0a0a0b', opacity: 1 }];
    const slot = surface.side > 0 ? 'discA' : 'discB';
    const picture = this.#image(`${slot}/${surface.record}`, artworkOf(config, slot, surface.record)?.src);
    const pattern = record.pattern === 'picture' && !picture ? 'solid' : record.pattern;
    const clear = pattern !== 'picture' && colors.some(({ opacity }) => opacity < 1);
    const area = [dimensions.radius * 2, dimensions.radius * 2] as const;
    const art = this.#artwork(slot, area, '#ffffff', surface.record);
    const uniforms: Uniforms = {
      uSelf,
      uTurns: { value: textures.turns },
      uGrooves: { value: textures.grooves },
      uGrooveRange: { value: new Vector2(map.innerRadius, map.outerRadius) },
      uGrooveSteps: { value: map.steps },
      uSide: { value: surface.side },
      uIor: { value: 1.54 },
      uPolish: { value: 0.012 },
      uThickness: { value: record.weight === 'heavy' ? 1.45 : 1 },
      uColorCount: { value: Math.min(colors.length, MAX_VINYL_COLORS) },
      uColors: {
        value: Array.from({ length: MAX_VINYL_COLORS }, (_, i) => {
          const { color, opacity } = colors[Math.min(i, colors.length - 1)] as (typeof colors)[number];
          return new Vector4(...linearColor(color), opacity);
        }),
      },
      uPatternScale: { value: record.scale },
      uPatternAmount: { value: record.amount },
      uPatternSeed: { value: createRandom(`${config.seed}/${surface.record}/${surface.side}`).int(2 ** 31) },
      uDiscRadius: { value: dimensions.radius },
      uPicture: { value: picture ?? this.#blank },
      uBlank: art['uBlank'] as { value: unknown },
      uPictureMatrix: art['uArtworkMatrix'] as { value: unknown },
    };
    const make = (pass?: 1 | 2, extra: object = {}) => {
      const material = this.#material(vinylFragment, uniforms, {
        defines: { PATTERN: VINYL_PATTERNS.indexOf(pattern), ...(pass && { CLEAR: pass }) },
        ...extra,
      });
      discard(() => this.#replaced.push(material));
      return material;
    };
    mesh.userData['clear'] = clear;
    if (!clear) {
      mesh.material = make();
      return;
    }
    Object.assign(uniforms, this.#seen[surface.record]);
    const mix = { transparent: true, depthWrite: false, blending: CustomBlending } as const;
    mesh.material = make(2, { ...mix, blendSrc: OneFactor, blendDst: OneFactor });
    const behind = new Mesh(
      mesh.geometry,
      make(1, {
        ...mix,
        blendSrc: ZeroFactor,
        blendDst: SrcColorFactor,
        blendSrcAlpha: OneFactor,
        blendDstAlpha: OneMinusSrcAlphaFactor,
      }),
    );
    behind.frustumCulled = false;
    behind.userData['clear'] = true;
    behind.userData['behind'] = true;
    mesh.parent?.add(behind);
    discard(() => behind.removeFromParent());
  }

  #wrap(discard: (free: () => void) => void): void {
    const { config } = this;
    const { width, height, depth } = this.package;
    const { tension, gloss, opened } = config.film;
    // Room for the film's own thickness, so that it never touches the print in the depth buffer.
    const gap = 0.1;
    const radius = Math.min(0.55, depth / 2);
    const shell = {
      width: width + 2 * gap,
      height: height + 2 * gap,
      depth: depth + 2 * gap,
      edgeRadius: radius,
      cornerRadius: Math.max(radius, 0.95),
    };
    const wrap = halfSlabWrap(shell);
    const area = { halfWidth: shell.width / 2 + wrap, halfHeight: shell.height / 2 + wrap };
    const options = {
      size: this.#host.detail,
      creases: {
        width: shell.width,
        height: shell.height,
        wrap,
        amount: 1.75 - 1.45 * tension,
        seed: config.seed,
        mouth: 1 as const,
      },
      waves: { slope: 0.008 + 0.012 * (1 - tension), length: 120 },
      texture: 0.0026,
      seed: config.seed % 65536,
    };
    // A relief takes some hundred megabytes and a moment to make. Equal sleeves share theirs, and gloss or a cut keep it.
    const key = JSON.stringify([area, options]);
    if (!this.#relief || !this.#host.reliefs.holds(key, this.#relief.value)) {
      this.#unwrap();
      this.#relief = this.#host.reliefs.take(key, () =>
        renderRelief(this.#host.renderer, area, { ...options, creases: creaseField(options.creases) }),
      );
    }
    const relief = this.#relief.value;
    const front = halfSlab(shell);
    const transform = reliefTransform(area);
    for (const [mesh, side] of [
      [front, 1],
      [turnToBack(front), -1],
    ] as const) {
      const g = geometry(mesh);
      const material = this.#material(
        filmFragment,
        {
          uSelf: { value: -1 },
          uRelief: { value: relief.slopes },
          uReliefBias: this.#reliefBias,
          uBody: { value: relief.body },
          // The back shows the same sheet turned over, upside down so that the two sides do not look alike.
          uReliefTransform: {
            value: side > 0 ? transform : new Vector4(-transform.x, -transform.y, 0.5, 0.5),
          },
          uIor: { value: 1.5 },
          uRoughness: { value: 0.012 + 0.22 * (1 - gloss) ** 1.5 },
          uDimming: { value: 0.02 + 0.05 * (1 - gloss) },
          uCut: {
            value: new Vector4(width / 2 - 1.5 - 9 * opened, side, 1.5 + 5 * opened, opened >= 0.3 ? 1 : 0),
          },
        },
        overlay,
      );
      const object = new Mesh(g, material);
      object.renderOrder = 40;
      object.frustumCulled = false;
      this.#film.add(object);
      discard(() => {
        g.dispose();
        this.#replaced.push(material);
        object.removeFromParent();
      });
    }
  }

  #relief: { readonly value: Relief; readonly release: () => void } | undefined;
  /** Gives the film's relief back. */
  #unwrap(): void {
    this.#relief?.release();
    this.#relief = undefined;
  }

  #stick(sticker: StickerConfig, order: number, discard: (free: () => void) => void): void {
    const { config } = this;
    const round = sticker.shape === 'circle';
    const [w, h] = [sticker.width, round ? sticker.width : sticker.height];
    let texture = this.#image(`sticker${order}`, sticker.src);
    if (!texture && sticker.text) {
      texture = textTexture(sticker, w, h);
      const own = texture;
      discard(() => own.dispose());
    }
    const cut = sticker.shape === 'die-cut' && texture;
    const margin = 5 + (cut ? sticker.border : 0);
    const patch = [w + 2 * margin, h + 2 * margin] as const;
    const image = texture?.image as { width: number; height: number } | undefined;
    // A die-cut keeps the image's own proportions.
    const print: [number, number] = [w, h];
    if (cut && image) {
      const scale = Math.min(w / image.width, h / image.height);
      print[0] = image.width * scale;
      print[1] = image.height * scale;
    }
    const outline = cut
      ? dieCutOutline(texture?.image as CanvasImageSource, patch, print, sticker.border)
      : undefined;
    if (outline) discard(() => outline.texture.dispose());

    const onFilm = sticker.on === 'film' && config.film.enabled;
    const partId = sticker.surface === 'front' ? this.package.frontPart : this.package.backPart;
    const index = this.package.parts.findIndex((part) => part.id === partId);
    const part = this.package.parts[index];
    if (!part) return;
    const g = stickerPatch(patch, sticker, order + config.seed, part.bow);
    const loose = looseSide(order + config.seed);
    const material = this.#material(
      stickerFragment,
      {
        uSelf: this.#selfOf(index),
        uArea: { value: new Vector2(...patch) },
        uArtwork: { value: texture ?? this.#blank },
        uHasArtwork: { value: texture ? 1 : 0 },
        uArtworkMatrix: {
          value: image ? artworkMatrix(print, [image.width, image.height], PLAIN) : new Matrix3(),
        },
        uBlank: { value: new Vector3() },
        uOutline: { value: outline?.texture ?? this.#blank },
        uOutlineRange: { value: outline?.range ?? 1 },
        uShape: {
          value: new Vector4(w / 2, h / 2, Math.min(sticker.radius, w / 2, h / 2), round ? 0 : cut ? 2 : 1),
        },
        uThickness: { value: sticker.thickness },
        uLift: { value: sticker.lift },
        uLoose: { value: new Vector2(Math.cos(loose), Math.sin(loose)) },
        uStock: { value: vec3(sticker.color) },
        uMaterial: { value: ['paper', 'gloss', 'clear', 'foil', 'holographic'].indexOf(sticker.material) },
      },
      overlay,
    );
    const mesh = new Mesh(g, material);
    mesh.frustumCulled = false;
    mesh.renderOrder = (onFilm ? 50 : 30) + order;
    // Face of the part that carries it, in the part's own space.
    const outer = config.packaging.type === 'none' ? this.package.depth / 2 : this.#outerFace(partId);
    const lift = 0.06 + order * 0.012 + (onFilm ? 0.12 : 0);
    const back = sticker.surface === 'back';
    mesh.position.set(back ? -sticker.x : sticker.x, sticker.y, (back ? -1 : 1) * (outer + lift));
    mesh.rotation.set(0, back ? Math.PI : 0, (sticker.rotation * Math.PI) / 180);
    mesh.name = `sticker${order}`;
    mesh.userData['sticker'] = order;
    (this.#parts.get(partId) as Group).add(mesh);
    discard(() => {
      g.dispose();
      this.#replaced.push(material);
      mesh.removeFromParent();
    });
  }

  /** Distance from a part's own middle plane to its printed face. */
  #outerFace(id: string): number {
    const part = this.package.parts.find((p) => p.id === id);
    let far = 0;
    for (const { mesh, surface } of part?.surfaces ?? []) {
      if (surface.kind !== 'print') continue;
      // The corners stay flat even where the mouth bows open.
      for (let i = 0; i < mesh.position.length; i += 3) {
        if (Math.abs(mesh.position[i] as number) < 40)
          far = Math.max(far, Math.abs(mesh.position[i + 2] as number));
      }
    }
    return far;
  }

  readonly #selves: { value: number }[] = [];
  /** Bits of the flat parts that must not shade this part: its own. They follow the pose. */
  #selfOf(index: number): { value: number } {
    this.#selves[index] ??= { value: 0 };
    return this.#selves[index];
  }

  /** Moves everything to a pose. Returns notes about poses that are not possible. */
  pose(wanted: Pose): readonly SceneNote[] {
    const { config } = this;
    const { pose, film, notes } = possiblePose(config, wanted);
    const placed = placeParts(this.package, config, pose);
    this.#film.visible = film;
    this.#stage.rotation.x = (pose.pitch * Math.PI) / 180;
    this.#product.rotation.y = (pose.yaw * Math.PI) / 180;
    for (const [id, group] of this.#parts) {
      const at = placed.get(id) as Placement;
      group.position.set(at.x, at.y, at.z);
      group.rotation.set(0, at.turn, at.spin);
      group.rotation.order = 'YZX';
      group.scale.z = at.thick ?? 1;
    }
    // The film lies around the closed product, wherever that stands.
    const first = this.package.parts[0];
    const stand = first && placed.get(first.id);
    if (first && stand) this.#film.position.set(stand.x - first.rest[0], 0, stand.z - first.rest[2]);
    const { height } = this.package;
    const { ground } = config.background;
    if (ground === 'floor') {
      this.#ground.position.set(0, -height / 2 - 0.2, 0);
      this.#ground.rotation.set(-Math.PI / 2, 0, 0);
    } else if (ground === 'wall') {
      this.#ground.rotation.set(0, 0, 0);
      const [c, sine] = [Math.cos((pose.yaw * Math.PI) / 180), Math.sin((pose.yaw * Math.PI) / 180)];
      const depths = this.package.parts.flatMap((part) =>
        outline(part, placed.get(part.id) as Placement).map(([x, , z]) => sine * x - c * z),
      );
      const reach = Math.max(...depths) + 1;
      this.#ground.position.set(0, 0, -reach);
    }
    this.scene.updateMatrixWorld(true);
    const closed =
      pose.record === 0 &&
      pose.inner === 0 &&
      pose.explode === 0 &&
      config.packaging.type !== 'none' &&
      !(config.packaging.type === 'box' && pose.open > 0);
    this.#block(closed);
    this.#sort(closed);
    return notes.map((message) => ({ kind: 'pose' as const, message }));
  }

  /** Tells the shaders which flat parts block light. */
  #block(closed: boolean): void {
    const u = this.#studio;
    const { config } = this;
    const slots: {
      part: number;
      z: number;
      shape: [number, number, number];
      side?: number;
      tint?: Vector3;
      minor?: boolean;
    }[] = [];
    this.package.parts.forEach((part, index) => {
      const { x, y, round, z } = part.blocks;
      const content = /^(inner|record)/.test(part.id);
      if (content && closed) return;
      if (content || part.id === 'spine' || part.id === 'lid' || part.id === 'base') {
        const hole =
          part.id.startsWith('inner') && config.inner.type === 'die-cut'
            ? recordDimensions({ size: config.size }).label
            : 0;
        const record = /^record(\d+)$/.exec(part.id);
        const tint = record ? vinylTint(config.records[Number(record[1])]) : undefined;
        slots.push({ part: index, z, shape: [x, y, round ? -1 : hole], ...(tint ? { tint } : {}) });
        // Clear compound lets coloured light through; the label in its middle does not.
        if (tint) {
          const { label } = recordDimensions({ size: config.size });
          slots.push({ part: index, z, shape: [label, label, -1], minor: true });
        }
        // Light level with the bottom of a box would slip past it, so one of its side walls blocks light too.
        if (part.id === 'lid' || part.id === 'base')
          slots.push({ part: index, z: z / 2, shape: [Math.abs(z / 2), y, 0], side: x, minor: true });
        return;
      }
      // Both boards of a pocket, so that a record in its mouth gets the crisp shadow of the front one.
      const face = this.#faces.get(part) ?? this.#outerFace(part.id);
      this.#faces.set(part, face);
      slots.push({ part: index, z: face, shape: [x, y, 0] }, { part: index, z: -face, shape: [x, y, 0] });
    });
    const { kept, own } = shareSlots(slots, this.package.parts.length, MAX_OCCLUDERS);
    for (const [index, bits] of own.entries()) this.#selfOf(index).value = bits;
    for (const [slot, { part, z, shape, side, tint }] of kept.entries()) {
      const group = this.#parts.get(this.package.parts[part]?.id as string) as Group;
      (u.uOccluderCenter.value[slot] as Vector3).set(side ?? 0, 0, z).applyMatrix4(group.matrixWorld);
      (u.uOccluderAcross.value[slot] as Vector3)
        .set(side === undefined ? 1 : 0, 0, side === undefined ? 0 : 1)
        .transformDirection(group.matrixWorld);
      (u.uOccluderUp.value[slot] as Vector3).set(0, 1, 0).transformDirection(group.matrixWorld);
      (u.uOccluderShape.value[slot] as Vector3).set(...shape);
      const passes = u.uOccluderTint.value[slot] as Vector3;
      if (tint) passes.copy(tint);
      else passes.set(0, 0, 0);
    }
    u.uOccluderCount.value = kept.length;
  }
  readonly #faces = new WeakMap<object, number>();

  /** The clear records, from back to front, each with what must not be drawn when the scene behind it is. */
  get layers(): readonly Layer[] {
    return this.#layers;
  }

  /** Clear discs are blended, so they are drawn from back to front, each one's filter before its light. */
  #sort(hidden: boolean): void {
    const discs = [...this.#parts.entries()]
      .filter(([id]) => id.startsWith('record'))
      .map(([id, group]) => ({
        group,
        index: Number(id.slice('record'.length)),
        z: new Vector3().setFromMatrixPosition(group.matrixWorld).z,
      }))
      .sort((a, b) => a.z - b.z);
    discs.forEach(({ group }, i) => {
      for (const child of group.children) {
        if (child.userData['clear']) child.renderOrder = 10 + i * 2 + (child.userData['behind'] ? 0 : 1);
      }
    });
    const clear = discs.filter(({ group }) => group.children.some((child) => child.userData['clear']));
    this.#layers = hidden
      ? []
      : clear.map(({ index }, i) => ({
          uniforms: this.#seen[index] as BehindUniforms,
          // Film and the records in front of this one do not lie behind it.
          hide: [this.#film, ...clear.slice(i).map(({ group }) => group)],
        }));
  }

  /** Whether the next frame is one of many that are averaged. Those may show finer detail without flicker. */
  set averaging(value: boolean) {
    this.#reliefBias.value = value ? -1.3 : 0.5;
  }

  /** Tells the scene what stands behind it: linear colour, or nothing when the picture is transparent. */
  set backdrop(color: readonly [number, number, number] | undefined) {
    const [r, g, b] = color ?? [0, 0, 0];
    // The ground needs what the screen shows, a reflection the light that leads to it.
    this.#level.value = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    const exposure = 2 ** this.config.lighting.exposure;
    this.#studio.uBehind.value.set(r / exposure, g / exposure, b / exposure, color ? 1 : 0);
  }

  /** One framing for the resting product and everything its animation does, so the picture neither pumps nor cuts. */
  framing(aspect: number, animation = this.config.animation): Framing {
    const { pose } = possiblePose(this.config, basePose(this.config));
    const through = posesOf({ ...this.config, animation });
    return frame(this.package, this.config, pose, aspect, undefined, through);
  }

  /** Points the camera. Zoom and pan are applied on top of the framing. */
  aim(framing: Framing, pose: Pose, aspect: number): void {
    const { camera } = this;
    const at = cameraPosition(this.package, this.config, framing, pose);
    const distance = framing.distance / pose.zoom;
    camera.fov = this.config.camera.fov;
    camera.aspect = aspect;
    camera.near = Math.max(distance - 1500, distance * 0.04, 2);
    camera.far = distance + 4000;
    camera.position.set(...at);
    camera.rotation.set(0, 0, 0);
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
    // The whole picture, whatever tile of it is drawn.
    const tall = Math.tan((camera.fov * Math.PI) / 360);
    this.#lens.value.set(1 / (tall * aspect), 1 / tall);
  }

  /**
   * Everything under a point of the picture, from front to back, as posed and aimed last. The point is given as shares of
   * the picture from its upper left corner. Film is left out, because it covers all of a sealed package.
   */
  partsAt(x: number, y: number): PartHit[] {
    const ray = new Raycaster();
    ray.setFromCamera(new Vector2(x * 2 - 1, 1 - y * 2), this.camera);
    return ray.intersectObjects([...this.#parts.values()], true).flatMap(({ object, uv }) => {
      if (!uv) return [];
      const { surface, sticker } = object.userData as { surface?: Surface; sticker?: number };
      if (surface) return [partOf(surface, uv.x, uv.y)];
      const config = sticker === undefined ? undefined : this.config.stickers[sticker];
      if (sticker === undefined || !config || !insideSticker(config, uv.x, uv.y)) return [];
      return [{ part: 'sticker' as const, sticker, x: uv.x, y: uv.y }];
    });
  }

  /** After a lost context, pictures drawn on the GPU have to be made again. */
  restore(): void {
    this.#clear('film');
    this.#build();
  }

  dispose(): void {
    for (const name of Object.keys(this.#keys)) this.#clear(name);
    this.#unwrap();
    this.tidy();
    this.#images.dispose();
    this.#blank.dispose();
    this.#nothing?.dispose();
    this.#ground.geometry.dispose();
    (this.#ground.material as RawShaderMaterial).dispose();
  }
}

/**
 * Chooses which flat parts block light when there are more than the shaders can hold: a label or a side wall goes without
 * before a whole part does. `own` has the bits of each part's own, which must not shade it.
 */
export function shareSlots<T extends { readonly part: number; readonly minor?: boolean }>(
  slots: readonly T[],
  parts: number,
  limit: number,
): { kept: T[]; own: number[] } {
  const kept = [...slots.filter(({ minor }) => !minor), ...slots.filter(({ minor }) => minor)].slice(
    0,
    limit,
  );
  const own = Array.from({ length: parts }, () => 0);
  for (const [i, { part }] of kept.entries()) own[part] = (own[part] as number) | (1 << i);
  return { kept, own };
}

/** Light that passes through a record, averaged over its colours. Nothing when none of them is clear. */
export function vinylTint(record: GrooveframeConfig['records'][number] | undefined): Vector3 | undefined {
  if (!record || record.pattern === 'picture' || !record.colors.some(({ opacity }) => opacity < 1))
    return undefined;
  const sum = new Vector3();
  const used = record.pattern === 'solid' ? record.colors.slice(0, 1) : record.colors;
  // As in the shader: pigment dyes the compound and scatters light back, grooves return a fifth, both faces reflect.
  const path = 1.15 * (record.weight === 'heavy' ? 1.45 : 1);
  for (const { color, opacity } of used) {
    const [r, g, b] = linearColor(color).map(
      (c) => Math.max(c, 0.002) ** (path * opacity) * (1 - opacity ** 3) * 0.8 * 0.91,
    );
    sum.add(new Vector3(r, g, b));
  }
  return sum.divideScalar(used.length);
}

/** Direction in which the edge of a sticker comes loose, as an angle on its face: a lower corner, where thumbs get at it. */
export function looseSide(seed: number): number {
  const turn = createRandom(seed).range(-0.75, 0.75);
  return turn - (turn < 0 ? 0.3 : -0.3) - Math.PI / 2;
}

/**
 * A slightly curved patch that carries a sticker. It follows the board below, and loose edges rise from the surface, one
 * corner more than the rest.
 */
export function stickerPatch(
  size: readonly [number, number],
  sticker: Pick<StickerConfig, 'lift' | 'surface' | 'x' | 'y' | 'rotation'>,
  seed: number,
  bow?: Bow,
): BufferGeometry {
  const { lift } = sticker;
  const side = sticker.surface === 'back' ? -1 : 1;
  const angle = (sticker.rotation * Math.PI) / 180;
  const [c, s] = [Math.cos(angle), Math.sin(angle)];
  const cells = 20;
  const g = new PlaneGeometry(size[0], size[1], cells, cells);
  const p = g.getAttribute('position');
  const uv = g.getAttribute('uv');
  const n = g.getAttribute('normal');
  const corner = looseSide(seed);
  const height = (x: number, y: number) => {
    const r = Math.min(Math.hypot((2 * x) / size[0], (2 * y) / size[1]), 1.42);
    const towards = 0.5 + 0.5 * Math.cos(Math.atan2(y, x) - corner);
    const board = bow ? bow(side * (sticker.x + c * x - s * y), sticker.y + s * x + c * y, side) : 0;
    return board + lift * 1.2 * r ** 5 * (0.2 + 0.8 * towards ** 3);
  };
  const tangent = new Float32Array(p.count * 4);
  for (let i = 0; i < p.count; i++) {
    const [x, y] = [p.getX(i), p.getY(i)];
    const e = 0.2;
    const [dx, dy] = [
      (height(x + e, y) - height(x - e, y)) / (2 * e),
      (height(x, y + e) - height(x, y - e)) / (2 * e),
    ];
    const l = Math.hypot(dx, dy, 1);
    p.setZ(i, height(x, y));
    n.setXYZ(i, -dx / l, -dy / l, 1 / l);
    uv.setXY(i, x, y);
    tangent.set([1, 0, 0, 1], i * 4);
  }
  g.setAttribute('tangent', new BufferAttribute(tangent, 4));
  return g;
}

/** A plain printed sticker for when there is no image. */
function textTexture(sticker: StickerConfig, w: number, h: number): Texture {
  const scale = 768 / Math.max(w, h);
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(w * scale);
  canvas.height = Math.round(h * scale);
  const c = canvas.getContext('2d') as CanvasRenderingContext2D;
  if (sticker.material !== 'clear' && sticker.material !== 'foil' && sticker.material !== 'holographic') {
    c.fillStyle = sticker.color;
    c.fillRect(0, 0, canvas.width, canvas.height);
  }
  c.fillStyle = sticker.textColor;
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  const lines = sticker.text.split('\n').slice(0, 8);
  const room = sticker.shape === 'circle' ? 0.74 : 0.86;
  const font = (size: number, i: number) =>
    `${i === 0 ? 800 : 500} ${size}px system-ui, "Segoe UI", "Helvetica Neue", Arial, sans-serif`;
  let size = (canvas.height * room) / (lines.length * 1.15);
  for (const [i, line] of lines.entries()) {
    c.font = font(100, i);
    size = Math.min(size, (canvas.width * room * 100) / Math.max(c.measureText(line).width, 1));
  }
  size = Math.min(size, canvas.height * 0.4);
  lines.forEach((line, i) => {
    c.font = font(size, i);
    c.fillText(line, canvas.width / 2, canvas.height / 2 + (i - (lines.length - 1) / 2) * size * 1.15);
  });
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.flipY = false;
  texture.anisotropy = 8;
  return texture;
}
