import {
  type Camera,
  Color,
  DepthTexture,
  FloatType,
  GLSL3,
  HalfFloatType,
  LinearFilter,
  LinearMipmapLinearFilter,
  Matrix4,
  Mesh,
  type Object3D,
  OrthographicCamera,
  type PerspectiveCamera,
  PlaneGeometry,
  RawShaderMaterial,
  Scene,
  type Texture,
  Vector2,
  type Vector4,
  WebGLRenderer,
  WebGLRenderTarget,
} from 'three';
import { TextureCache } from './assets.js';
import type { Relief } from './film/relief.js';
import { displayFragment } from './glsl/surface.js';
import { beforeScreen, SHOULDER } from './shoulder.js';

/** What a clear surface needs to show the scene behind it. */
export const behindUniforms = () => ({
  uScene: { value: null as Texture | null },
  uSceneDepth: { value: null as Texture | null },
  uSceneScale: { value: new Vector2(1, 1) },
  uSceneRange: { value: new Vector2(1, 2) },
  uToScene: { value: new Matrix4() },
});
export type BehindUniforms = ReturnType<typeof behindUniforms>;

/** A clear object, and what to leave out of the picture of the scene behind it. */
export interface Layer {
  readonly uniforms: BehindUniforms;
  readonly hide: readonly Object3D[];
}

/** Longest side of the picture taken of the scene behind clear vinyl, which is only ever seen blurred. */
const BEHIND_LIMIT = 1536;

export interface DrawOptions {
  readonly scene: Scene;
  readonly camera: PerspectiveCamera;
  readonly width: number;
  readonly height: number;
  /** Linear backdrop and its opacity. */
  readonly backdrop: Vector4;
  readonly exposure: number;
  /** Clear objects, from back to front. */
  readonly layers: readonly Layer[];
}

/** A running average of jittered frames. */
interface Sum {
  readonly owner: object;
  count: number;
  readonly width: number;
  readonly height: number;
}

/** Someone who has, or waits for, the averaging buffers. */
interface Claim {
  readonly owner: object;
  readonly again: () => void;
  readonly urgent: boolean;
}

/** Things that are costly to make and to keep, shared by everyone who asks for the same one. */
export class Shared<T extends { dispose(): void }> {
  #entries = new Map<string, { users: number; readonly value: T }>();

  take(key: string, make: () => T): { readonly value: T; readonly release: () => void } {
    const entry = this.#entries.get(key) ?? { users: 0, value: make() };
    this.#entries.set(key, entry);
    entry.users++;
    return {
      value: entry.value,
      release: () => {
        if (--entry.users > 0) return;
        if (this.#entries.get(key) === entry) this.#entries.delete(key);
        entry.value.dispose();
      },
    };
  }

  /** Whether this is still what others would get for the key. */
  holds(key: string, value: T): boolean {
    return this.#entries.get(key)?.value === value;
  }

  /** Makes everything new for whoever asks from now on. Those who have something still give it back. */
  forget(): void {
    this.#entries = new Map();
  }
}

const passVertex = `in vec3 position; out vec2 vUv; void main() { vUv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }`;

/** The browser gives no graphics context: it cannot, it may not, or it is busy. */
export class NoContextError extends Error {
  override name = 'NoContextError';
  constructor() {
    super('This browser cannot draw in 3D at the moment: WebGL 2 is missing, switched off or busy.');
  }
}

/**
 * The one WebGL context of a page. Browsers allow only a few contexts and each would compile the shaders again, so
 * every viewer draws here and copies the picture to its own canvas.
 */
export class RenderHost extends EventTarget {
  readonly renderer: WebGLRenderer;
  readonly textures: TextureCache;
  readonly reliefs = new Shared<Relief>();
  readonly canvas: HTMLCanvasElement;
  /** Largest relief the device should be asked for. */
  readonly detail: number;
  #frame: WebGLRenderTarget | undefined;
  readonly #behind: WebGLRenderTarget[] = [];
  #sums: [WebGLRenderTarget, WebGLRenderTarget] | undefined;
  readonly #clear = new Color();
  readonly #screen = new Scene();
  readonly #screenCamera: Camera = new OrthographicCamera();
  readonly #display: RawShaderMaterial;
  readonly #blend: RawShaderMaterial;
  readonly #quad: Mesh;
  #sum: Sum | undefined;
  #averaging: Claim | undefined;
  /** A large picture was made, and its buffers are still there. */
  #large = false;
  readonly #waiting = new Map<object, Claim>();
  lost = false;

  constructor() {
    super();
    this.canvas = document.createElement('canvas');
    const attributes: WebGLContextAttributes = {
      antialias: false,
      alpha: true,
      premultipliedAlpha: true,
      depth: false,
      stencil: false,
      powerPreference: 'high-performance',
    };
    const context = this.canvas.getContext('webgl2', attributes);
    if (!context) throw new NoContextError();
    this.renderer = new WebGLRenderer({ canvas: this.canvas, context, ...attributes });
    this.renderer.autoClear = false;
    this.renderer.setPixelRatio(1);
    const { capabilities } = this.renderer;
    this.detail =
      capabilities.maxTextureSize >= 8192 && !matchMedia('(pointer: coarse)').matches ? 4096 : 2048;
    this.textures = new TextureCache(
      Math.min(capabilities.maxTextureSize, 4096),
      Math.min(capabilities.getMaxAnisotropy(), 16),
    );
    this.canvas.addEventListener('webglcontextlost', (event) => {
      event.preventDefault();
      this.lost = true;
      this.dispatchEvent(new Event('lost'));
    });
    this.canvas.addEventListener('webglcontextrestored', () => {
      this.lost = false;
      this.#sum = undefined;
      // What was drawn on the lost context is gone.
      this.reliefs.forget();
      this.dispatchEvent(new Event('restored'));
    });
    const pass = (fragmentShader: string, uniforms: Record<string, { value: unknown }>) =>
      new RawShaderMaterial({
        glslVersion: GLSL3,
        vertexShader: passVertex,
        fragmentShader,
        uniforms,
        depthTest: false,
        depthWrite: false,
      });
    this.#display = pass(displayFragment, {
      uFrame: { value: null },
      uScale: { value: new Vector2(1, 1) },
      uShoulder: { value: SHOULDER },
      uExposure: { value: 1 },
    });
    this.#blend = pass(
      // The first picture replaces what the buffer held. A value that is not a number would stay in the average for good.
      `precision highp float; precision highp sampler2D; in vec2 vUv; out vec4 color; uniform sampler2D uNew; uniform sampler2D uOld; uniform vec2 uScale; uniform vec2 uOldScale; uniform float uShare;
       void main() {
         vec4 before = uShare < 1.0 ? texture(uOld, vUv * uOldScale) : vec4(0.0);
         vec4 now = texture(uNew, vUv * uScale);
         if (any(isnan(now))) now = before;
         color = mix(before, clamp(now, 0.0, 12.0), uShare);
       }`,
      {
        uNew: { value: null },
        uOld: { value: null },
        uScale: { value: new Vector2(1, 1) },
        uOldScale: { value: new Vector2(1, 1) },
        uShare: { value: 1 },
      },
    );
    this.#quad = new Mesh(new PlaneGeometry(2, 2), this.#display);
    this.#quad.frustumCulled = false;
    this.#screen.add(this.#quad);
  }

  /** Draws what lies behind each clear object at half size. A tile of a large picture still gets the whole view. */
  #look({ scene, camera, width, height, layers }: DrawOptions): void {
    if (!layers.length) return;
    const view = camera.view?.enabled ? { ...camera.view } : undefined;
    if (view) camera.clearViewOffset();
    const full = Math.max(view?.fullWidth ?? width, view?.fullHeight ?? height);
    const scale = Math.min(0.5, BEHIND_LIMIT / full);
    const w = Math.max(Math.round((view?.fullWidth ?? width) * scale), 1);
    const h = Math.max(Math.round((view?.fullHeight ?? height) * scale), 1);
    layers.forEach(({ uniforms, hide }, i) => {
      let target = this.#behind[i];
      if (!target || target.width < w || target.height < h) {
        const size = [Math.max(w, target?.width ?? 0), Math.max(h, target?.height ?? 0)] as const;
        target?.depthTexture?.dispose();
        target?.dispose();
        target = new WebGLRenderTarget(...size, {
          type: HalfFloatType,
          magFilter: LinearFilter,
          minFilter: LinearMipmapLinearFilter,
          generateMipmaps: true,
          depthTexture: new DepthTexture(...size),
        });
        this.#behind[i] = target;
      }
      target.viewport.set(0, 0, w, h);
      const shown = hide.map((object) => object.visible);
      for (const object of hide) object.visible = false;
      this.renderer.setRenderTarget(target);
      this.renderer.clear(true, true, false);
      this.renderer.render(scene, camera);
      hide.forEach((object, j) => {
        object.visible = shown[j] as boolean;
      });
      uniforms.uScene.value = target.texture;
      uniforms.uSceneDepth.value = target.depthTexture;
      uniforms.uSceneScale.value.set(w / target.width, h / target.height);
      uniforms.uSceneRange.value.set(camera.near, camera.far);
      uniforms.uToScene.value.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    });
    if (view)
      camera.setViewOffset(
        view.fullWidth,
        view.fullHeight,
        view.offsetX,
        view.offsetY,
        view.width,
        view.height,
      );
  }

  #draw(options: DrawOptions): WebGLRenderTarget {
    const { scene, camera, width, height, backdrop, exposure } = options;
    let frame = this.#frame;
    if (!frame || frame.width < width || frame.height < height) {
      frame?.dispose();
      frame = new WebGLRenderTarget(
        Math.max(width, frame?.width ?? 0),
        Math.max(height, frame?.height ?? 0),
        {
          type: HalfFloatType,
          samples: 4,
          magFilter: LinearFilter,
          minFilter: LinearFilter,
        },
      );
      this.#frame = frame;
    }
    frame.viewport.set(0, 0, width, height);
    frame.scissor.set(0, 0, width, height);
    frame.scissorTest = true;
    // Three converts the clear colour for the target that is bound when it is set.
    this.renderer.setRenderTarget(frame);
    // The backdrop lies behind the product from the start, so clear vinyl tints it.
    const [r, g, b] = beforeScreen([backdrop.x, backdrop.y, backdrop.z]);
    const share = backdrop.w / (exposure || 1);
    this.renderer.setClearColor(this.#clear.setRGB(r * share, g * share, b * share), backdrop.w);
    this.#look(options);
    this.renderer.setRenderTarget(frame);
    this.renderer.clear(true, true, false);
    this.renderer.render(scene, camera);
    return frame;
  }

  #show(source: WebGLRenderTarget, { width, height, exposure }: DrawOptions): void {
    const { canvas, renderer } = this;
    if (canvas.width < width || canvas.height < height)
      renderer.setSize(Math.max(canvas.width, width), Math.max(canvas.height, height), false);
    const uniforms = this.#display.uniforms as Record<string, { value: unknown }>;
    (uniforms['uFrame'] as { value: unknown }).value = source.texture;
    (uniforms['uScale'] as { value: Vector2 }).value.set(width / source.width, height / source.height);
    (uniforms['uExposure'] as { value: unknown }).value = exposure;
    this.#quad.material = this.#display;
    renderer.setRenderTarget(null);
    renderer.setViewport(0, 0, width, height);
    renderer.render(this.#screen, this.#screenCamera);
  }

  /** Copies the picture just shown. Must run in the same task, before the browser clears the canvas. */
  copy(target: CanvasRenderingContext2D, width: number, height: number, x = 0, y = 0): void {
    target.drawImage(this.canvas, 0, this.canvas.height - height, width, height, x, y, width, height);
  }

  /**
   * Asks for the buffers that hold a running average. Only one owner has them at a time: two would undo each other's
   * work without end. When they are taken, `again` is called once they are this owner's. An urgent owner, such as an
   * export, takes them from one that only refines its picture; that one starts again later.
   */
  claim(owner: object, again: () => void, urgent = false): boolean {
    const holder = this.#averaging;
    if (holder && holder.owner !== owner) {
      if (!urgent || holder.urgent) {
        this.#waiting.set(owner, { owner, again, urgent });
        return false;
      }
      this.#waiting.set(holder.owner, holder);
    }
    this.#averaging = { owner, again, urgent };
    return true;
  }

  /**
   * Gives the buffers back, or stops waiting for them. After a `large` picture they are freed, once no other export works
   * with them; a view that only refines its picture starts again.
   */
  yield(owner: object, large = false): void {
    this.#waiting.delete(owner);
    const holder = this.#averaging;
    this.#large ||= large;
    if (this.#large && !(holder?.urgent && holder.owner !== owner)) {
      this.#large = false;
      this.trim();
    }
    if (this.#averaging?.owner !== owner) return;
    const waiting = [...this.#waiting.values()];
    const next = waiting.find((claim) => claim.urgent) ?? waiting[0];
    this.#averaging = next;
    if (!next) return;
    this.#waiting.delete(next.owner);
    next.again();
  }

  /** Marks this point in the queue of the graphics processor. */
  mark(): WebGLSync | null {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    const mark = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    return mark;
  }

  /** Whether everything drawn before the mark is finished. The mark is used up once it is. */
  reached(mark: WebGLSync): boolean {
    if (this.lost) return true;
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    if (gl.getSyncParameter(mark, gl.SYNC_STATUS) === gl.UNSIGNALED) return false;
    gl.deleteSync(mark);
    return true;
  }

  async finished(): Promise<void> {
    const mark = this.mark();
    while (mark && !this.reached(mark)) await soon();
  }

  /** Draws one frame. */
  draw(options: DrawOptions): void {
    this.#show(this.#draw(options), options);
  }

  /**
   * Adds one jittered frame to the running average of `owner` and shows the average. Returns how many frames it holds.
   * Another owner, or a new size, starts again; so does `restart`.
   */
  accumulate(owner: object, options: DrawOptions, restart: boolean): number {
    const { width, height } = options;
    const sum = this.#sum;
    const same = !restart && sum?.owner === owner && sum.width === width && sum.height === height;
    const state: Sum = same ? (sum as Sum) : { owner, count: 0, width, height };
    this.#sum = state;
    const [jx, jy] = [spread(halton(state.count + 1, 2)), spread(halton(state.count + 1, 3))];
    const { camera } = options;
    const view = camera.view?.enabled ? { ...camera.view } : undefined;
    const full = view ?? { fullWidth: width, fullHeight: height, offsetX: 0, offsetY: 0, width, height };
    camera.setViewOffset(
      full.fullWidth,
      full.fullHeight,
      full.offsetX + jx,
      full.offsetY + jy,
      full.width,
      full.height,
    );
    const frame = this.#draw(options);
    if (view)
      camera.setViewOffset(
        view.fullWidth,
        view.fullHeight,
        view.offsetX,
        view.offsetY,
        view.width,
        view.height,
      );
    else camera.clearViewOffset();

    let sums = this.#sums;
    if (!sums || sums[0].width < width || sums[0].height < height) {
      const [w, h] = [Math.max(width, sums?.[0].width ?? 0), Math.max(height, sums?.[0].height ?? 0)];
      for (const target of sums ?? []) target.dispose();
      const type = this.renderer.extensions.has('EXT_color_buffer_float') ? FloatType : HalfFloatType;
      const make = () => new WebGLRenderTarget(w, h, { type, depthBuffer: false });
      sums = [make(), make()];
      this.#sums = sums;
      state.count = 0;
    }
    const [into, from] = state.count % 2 === 0 ? sums : [sums[1], sums[0]];
    const uniforms = this.#blend.uniforms as Record<string, { value: unknown }>;
    (uniforms['uNew'] as { value: unknown }).value = frame.texture;
    (uniforms['uOld'] as { value: unknown }).value = from.texture;
    (uniforms['uScale'] as { value: Vector2 }).value.set(width / frame.width, height / frame.height);
    (uniforms['uOldScale'] as { value: Vector2 }).value.set(width / from.width, height / from.height);
    (uniforms['uShare'] as { value: unknown }).value = 1 / (state.count + 1);
    this.#quad.material = this.#blend;
    into.viewport.set(0, 0, width, height);
    this.renderer.setRenderTarget(into);
    this.renderer.render(this.#screen, this.#screenCamera);
    state.count++;
    this.#show(into, options);
    return state.count;
  }

  /** Lets go of the large buffers after an export. They come back when needed. */
  trim(): void {
    this.#frame?.dispose();
    this.#frame = undefined;
    for (const target of this.#sums ?? []) target.dispose();
    this.#sums = undefined;
    this.#sum = undefined;
    for (const target of this.#behind.splice(0)) {
      target.depthTexture?.dispose();
      target.dispose();
    }
    this.renderer.setSize(1, 1, false);
  }

  dispose(): void {
    this.trim();
    this.#display.dispose();
    this.#blend.dispose();
    this.#quad.geometry.dispose();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
  }
}

/** A short wait. Browsers slow the timers of hidden pages down to one a second or less, but not their messages. */
function soon(): Promise<void> {
  if (!document.hidden) return new Promise((next) => setTimeout(next, 4));
  return new Promise((next) => {
    const { port1, port2 } = new MessageChannel();
    port1.onmessage = () => {
      port1.close();
      next();
    };
    port2.postMessage(null);
  });
}

/**
 * From even numbers between 0 and 1 to places around the middle of a pixel, denser in the middle. If each pixel gathered
 * only its own square, a thin bright line that leans a little would turn into a row of beads.
 */
function spread(even: number): number {
  const reach = 0.85;
  return reach * (even < 0.5 ? Math.sqrt(2 * even) - 1 : 1 - Math.sqrt(2 - 2 * even));
}

function halton(index: number, base: number): number {
  let [f, r, i] = [1, 0, index];
  while (i > 0) {
    f /= base;
    r += f * (i % base);
    i = Math.floor(i / base);
  }
  return r;
}

let shared:
  | { host: RenderHost; users: number; timer?: ReturnType<typeof setTimeout> | undefined }
  | undefined;

/** The page's shared host. Every caller must give it back with `releaseHost`. */
export function acquireHost(): RenderHost {
  if (!shared) shared = { host: new RenderHost(), users: 0 };
  clearTimeout(shared.timer);
  shared.users++;
  return shared.host;
}

/** Gives the host back. The context is freed a little after its last user has gone. */
export function releaseHost(): void {
  if (!shared) return;
  shared.users--;
  if (shared.users > 0) return;
  shared.timer = setTimeout(() => {
    if (shared && shared.users === 0) {
      shared.host.dispose();
      shared = undefined;
    }
  }, 3000);
}
