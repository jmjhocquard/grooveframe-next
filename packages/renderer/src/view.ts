import {
  type AnimationConfig,
  basePose,
  type Framing,
  type GrooveframeConfig,
  type Pose,
  poseAt,
} from '@grooveframe/core/internal';
import { Vector4 } from 'three';
import { acquireHost, type RenderHost, releaseHost } from './host.js';
import { linearColor } from './lightings.js';
import { type PartHit, ProductScene, type SceneNote } from './scene.js';

export interface StillOptions {
  readonly width: number;
  readonly height: number;
  readonly type?: 'image/png' | 'image/jpeg' | 'image/webp';
  /** 0 to 1, for JPEG and WebP. */
  readonly quality?: number;
  /** Overrides the configuration. JPEG has no transparency and always gets the backdrop. */
  readonly transparent?: boolean;
  /** Frames averaged per pixel. More gives cleaner glints and edges. */
  readonly samples?: number;
  /** Second of the animation to show. The pose on screen by default. */
  readonly time?: number;
  readonly onProgress?: (share: number) => void;
  readonly signal?: AbortSignal;
}

export interface SequenceOptions
  extends Pick<StillOptions, 'width' | 'height' | 'transparent' | 'samples' | 'signal'> {
  /** Pictures per second. */
  readonly fps: number;
  /** The movement to show. The one of the configuration by default. */
  readonly animation?: AnimationConfig;
  /** Share of the time between two pictures during which the shutter is open, 0 to 1. 0 keeps every picture sharp. */
  readonly motionBlur?: number;
}

export interface SequenceFrame {
  /** Holds this picture until the next one is asked for. */
  readonly canvas: HTMLCanvasElement;
  readonly index: number;
  /** Number of pictures in the whole sequence. */
  readonly count: number;
  /** Second of the finished film at which it appears. */
  readonly time: number;
  /** The background is see-through. */
  readonly transparent: boolean;
}

/** The moments of a sequence. A loop leaves out its last picture, which would repeat the first. */
export function momentsOf({ duration, loop }: AnimationConfig, fps: number): number[] {
  const count = Math.max(Math.round(duration * fps), 1) + (loop ? 0 : 1);
  return Array.from({ length: count }, (_, i) => (i * duration) / Math.max(loop ? count : count - 1, 1));
}

/** Whether the last picture of a loop leads into the first. Whole turns make no difference. */
export function closes(config: GrooveframeConfig): boolean {
  const { duration } = config.animation;
  const [first, last] = [poseAt(config, 0), poseAt(config, duration * (1 - 1e-9))];
  return (Object.keys(first) as (keyof Pose)[]).every((key) => {
    const apart = Math.abs(Number(last[key] ?? 0) - Number(first[key] ?? 0));
    const turns = key === 'yaw' || key === 'pitch' || key === 'spin';
    return (turns ? Math.abs(apart - 360 * Math.round(apart / 360)) : apart) < 1e-3;
  });
}

const TILE = 1536;
const REFINE = 24;
/** A device that needs longer than this for one refining frame, in milliseconds, is left alone after a few of them. */
const PATIENCE = 90;

/** Shows one configured product on one canvas. Draws only when something has changed. */
export class ProductView {
  readonly canvas: HTMLCanvasElement;
  readonly #context: CanvasRenderingContext2D;
  readonly #host: RenderHost;
  readonly #scene: ProductScene;
  readonly #lost: () => void;
  readonly #restored: () => void;
  #pose: Pose;
  #width = 1;
  #height = 1;
  #frame = 0;
  #samples = 0;
  #enough = REFINE;
  #refinedAt = 0;
  /** Set while the graphics processor is still busy with this view's last frame. */
  #mark: WebGLSync | null = null;
  #refine = true;
  #dirty = false;
  /** Version of the scene whose shaders are known to be there, the kinds of them, and whether some are on their way. */
  #version = -1;
  #kinds = new Set<string>();
  #compiling = false;
  #disposed = false;
  /** Two of them: a film may be made in another shape than the page shows meanwhile. The newest comes first. */
  #framings: { key: string; value: Framing }[] = [];
  #poseNotes: readonly SceneNote[] = [];
  /** Called after every picture, with the number of frames averaged in it. */
  onDraw: ((samples: number) => void) | undefined;
  /** Called when the graphics context is lost or back. */
  onContext: ((lost: boolean) => void) | undefined;

  constructor(canvas: HTMLCanvasElement) {
    const context = canvas.getContext('2d');
    if (!context) throw new Error('This canvas is already in use.');
    this.canvas = canvas;
    this.#context = context;
    this.#host = acquireHost();
    this.#scene = new ProductScene(this.#host);
    this.#pose = basePose(this.#scene.config);
    this.#lost = () => this.onContext?.(true);
    this.#restored = () => {
      this.#version = -1;
      this.#kinds.clear();
      this.#compiling = false;
      this.#scene.restore();
      this.onContext?.(false);
      this.invalidate();
    };
    this.#host.addEventListener('lost', this.#lost);
    this.#host.addEventListener('restored', this.#restored);
  }

  get config(): GrooveframeConfig {
    return this.#scene.config;
  }

  /** What could not be shown as asked. */
  get notes(): readonly SceneNote[] {
    return [...this.#scene.notes, ...this.#poseNotes];
  }

  get pose(): Pose {
    return this.#pose;
  }

  /**
   * Shows a configuration, in its own pose or in another one, and resolves once all its images are in place or have
   * failed.
   */
  async apply(config: GrooveframeConfig, pose: Pose = basePose(config)): Promise<readonly SceneNote[]> {
    this.#pose = pose;
    await this.#scene.apply(config, () => {
      this.#framings = [];
      this.invalidate();
    });
    // The notes about the pose must not wait for the next picture.
    if (!this.#disposed) this.#prepare(this.#pose, this.#width / this.#height);
    return this.notes;
  }

  /** Moves the product. The camera keeps the framing of the configured pose. */
  setPose(pose: Pose): void {
    this.#pose = pose;
    this.invalidate();
  }

  /** Size of the picture in device pixels. */
  resize(width: number, height: number): void {
    const [w, h] = [Math.max(Math.round(width), 1), Math.max(Math.round(height), 1)];
    if (w === this.#width && h === this.#height) return;
    this.#width = w;
    this.#height = h;
    this.invalidate();
  }

  /** While nothing moves, a few more frames are averaged into a finer picture. */
  set refine(value: boolean) {
    this.#refine = value;
  }
  get refine(): boolean {
    return this.#refine;
  }

  invalidate(): void {
    if (this.#disposed) return;
    this.#dirty = true;
    this.#request();
  }

  #request(): void {
    if (this.#frame || this.#disposed) return;
    this.#frame = requestAnimationFrame(() => {
      this.#frame = 0;
      this.#step();
    });
  }

  #step(): void {
    if (this.#host.lost || this.#disposed) return;
    if (this.#mark) {
      // Frames asked for faster than they are drawn would pile up, and everything after them would wait.
      if (!this.#host.reached(this.#mark)) {
        this.#request();
        return;
      }
      this.#mark = null;
    }
    if (!this.#compile()) return;
    if (this.#dirty) {
      this.#dirty = false;
      this.#host.yield(this);
      this.draw();
      this.#mark = this.#host.mark();
      this.#samples = 0;
      this.#enough = REFINE;
      if (this.#refine) this.#request();
      return;
    }
    const now = performance.now();
    if (this.#samples > 0 && now - this.#refinedAt > PATIENCE) this.#enough = 6;
    if (this.#samples >= this.#enough) {
      this.#host.yield(this);
      return;
    }
    if (!this.#host.claim(this, () => this.#request())) return;
    this.#refinedAt = now;
    this.#prepare(this.#pose, this.#width / this.#height);
    this.#samples = this.#host.accumulate(
      this,
      this.#options(this.#width, this.#height, true),
      this.#samples === 0,
    );
    this.#mark = this.#host.mark();
    // The first frames of an average are no better than the picture already shown.
    if (this.#samples >= 4) this.#copy();
    this.#request();
  }

  /**
   * Whether every shader the scene needs is there. If not, they are compiled in the background, which can take a second,
   * and the last picture stays until then.
   */
  #compile(): boolean {
    if (this.#compiling) return false;
    if (this.#version === this.#scene.version) return true;
    const kinds = this.#scene.kinds();
    const known = [...kinds].every((kind) => this.#kinds.has(kind));
    this.#version = this.#scene.version;
    this.#kinds = kinds;
    if (known) return true;
    this.#compiling = true;
    this.#prepare(this.#pose, this.#width / this.#height);
    const done = () => {
      this.#compiling = false;
      this.invalidate();
    };
    this.#host.renderer.compileAsync(this.#scene.scene, this.#scene.camera).then(done, done);
    return false;
  }

  #prepare(pose: Pose, aspect: number, animation = this.config.animation): void {
    this.#poseNotes = this.#scene.pose(pose);
    const { config } = this.#scene;
    const key = `${aspect}/${JSON.stringify([config.pose, config.camera, animation])}`;
    const framing = this.#framings.find((each) => each.key === key) ?? {
      key,
      value: this.#scene.framing(aspect, animation),
    };
    if (this.#framings[0] !== framing)
      this.#framings = [framing, ...this.#framings.filter((each) => each !== framing)].slice(0, 2);
    this.#scene.aim(framing.value, pose, aspect);
  }

  #options(
    width: number,
    height: number,
    averaging: boolean,
    transparent = this.config.background.transparent,
  ) {
    const { config, scene, camera } = this.#scene;
    const [r, g, b] = linearColor(config.background.color);
    this.#scene.averaging = averaging;
    this.#scene.backdrop = transparent ? undefined : [r, g, b];
    return {
      scene,
      camera,
      width,
      height,
      exposure: 2 ** config.lighting.exposure,
      backdrop: new Vector4(r, g, b, transparent ? 0 : 1),
      layers: this.#scene.layers,
    };
  }

  /** Everything under a point of the picture, front to back. The point is given as shares from the upper left corner. */
  partsAt(x: number, y: number): PartHit[] {
    this.#prepare(this.#pose, this.#width / this.#height);
    return this.#scene.partsAt(x, y);
  }

  /** Draws at once, without waiting for the next frame. */
  draw(): void {
    if (this.#host.lost || this.#disposed) return;
    this.#prepare(this.#pose, this.#width / this.#height);
    this.#host.draw(this.#options(this.#width, this.#height, false));
    this.#scene.tidy();
    this.#copy();
  }

  #copy(): void {
    const { canvas } = this;
    if (canvas.width !== this.#width || canvas.height !== this.#height) {
      canvas.width = this.#width;
      canvas.height = this.#height;
    } else this.#context.clearRect(0, 0, canvas.width, canvas.height);
    this.#host.copy(this.#context, this.#width, this.#height);
    this.onDraw?.(Math.max(this.#samples, 1));
  }

  /** An empty canvas for a picture of this size, or an error that says why there is none. */
  #sheet(width: number, height: number): CanvasRenderingContext2D {
    if (!(width >= 1 && height >= 1 && width <= 16384 && height <= 16384))
      throw new RangeError(`A picture of ${width} by ${height} pixels cannot be made; the limit is 16384.`);
    if (this.#host.lost) throw new Error('The graphics context is lost. Try again in a moment.');
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext('2d');
    if (!context || canvas.width !== width)
      throw new Error(`This browser cannot make a picture of ${width} by ${height} pixels.`);
    return context;
  }

  /** Waits until the averaging buffers are free and keeps them for one piece of work. */
  async #borrow(owner: object): Promise<void> {
    await new Promise<void>((go) => {
      if (this.#host.claim(owner, go, true)) go();
    });
  }

  /** Draws one picture in tiles, averaging many frames. `poseOf` gives the pose for each of them. */
  async #paint(
    context: CanvasRenderingContext2D,
    owner: object,
    poseOf: (sample: number) => Pose,
    options: Pick<StillOptions, 'width' | 'height' | 'transparent' | 'signal' | 'onProgress'> & {
      readonly samples: number;
      /** The product as it was when the work began. */
      readonly config: GrooveframeConfig;
      readonly animation?: AnimationConfig | undefined;
    },
  ): Promise<void> {
    const { width, height, config, signal, transparent, animation, onProgress } = options;
    const samples = Math.round(options.samples);
    if (!(samples >= 1)) throw new RangeError('A picture needs at least one sample.');
    const columns = Math.ceil(width / TILE);
    const rows = Math.ceil(height / TILE);
    let done = 0;
    for (let row = 0; row < rows; row++) {
      for (let column = 0; column < columns; column++) {
        const [x, y] = [column * TILE, row * TILE];
        const [w, h] = [Math.min(TILE, width - x), Math.min(TILE, height - y)];
        for (let i = 0; i < samples; i++) {
          signal?.throwIfAborted();
          if (this.#disposed) throw new Error('The viewer was removed while its picture was being made.');
          if (this.#host.lost)
            throw new Error('The graphics context was lost while the picture was being made.');
          if (this.config !== config && JSON.stringify(this.config) !== JSON.stringify(config))
            throw new Error('The configuration was changed while the picture was being made.');
          // Another view may have drawn since the last sample: set everything again.
          this.#prepare(poseOf(i), width / height, animation);
          this.#scene.camera.setViewOffset(width, height, x, y, w, h);
          this.#host.accumulate(owner, this.#options(w, h, samples > 3, transparent), i === 0);
          this.#scene.camera.clearViewOffset();
          if (i === samples - 1) {
            context.clearRect(x, y, w, h);
            this.#host.copy(context, w, h, x, y);
          }
          done++;
          // Waiting here keeps the page alive. Reading an unfinished picture would block it instead.
          if (i % 8 === 7 || i === samples - 1) {
            await this.#host.finished();
            onProgress?.(done / (rows * columns * samples));
          }
        }
      }
    }
  }

  /** Draws a picture of any size onto a canvas of its own. */
  async still(options: StillOptions): Promise<HTMLCanvasElement> {
    const { width, height, samples = 32, signal, onProgress } = options;
    const context = this.#sheet(width, height);
    const { config } = this;
    const transparent = options.type === 'image/jpeg' ? false : options.transparent;
    const pose = options.time === undefined ? this.#pose : poseAt(this.config, options.time);
    const owner = {};
    await this.#borrow(owner);
    try {
      await this.#paint(context, owner, () => pose, {
        width,
        height,
        samples,
        config,
        ...(transparent === undefined ? {} : { transparent }),
        ...(signal && { signal }),
        ...(onProgress && { onProgress }),
      });
    } finally {
      this.#host.yield(owner, width > TILE || height > TILE);
    }
    this.invalidate();
    return context.canvas;
  }

  /**
   * Draws an animation picture by picture, each as carefully as a still and at its exact moment, however long it takes.
   * The view on the page keeps working meanwhile.
   */
  async *sequence(options: SequenceOptions): AsyncGenerator<SequenceFrame, void, undefined> {
    const { width, height, fps, samples = 12, signal, transparent, motionBlur = 0 } = options;
    if (!(fps > 0 && fps <= 240))
      throw new RangeError('A film has more than 0 and at most 240 pictures a second.');
    const { config } = this;
    const animation = options.animation ?? config.animation;
    if (animation.duration <= 0) throw new Error('There is no animation to show.');
    const context = this.#sheet(width, height);
    const moments = momentsOf(animation, fps);
    const shutter = (Math.min(Math.max(motionBlur, 0), 1) * animation.duration) / Math.max(moments.length, 1);
    const moving = { ...config, animation };
    const round = animation.loop && closes(moving);
    // The end of a loop is its start again.
    const end = animation.loop ? animation.duration * (1 - 1e-9) : animation.duration;
    const owner = {};
    try {
      for (const [index, moment] of moments.entries()) {
        await this.#borrow(owner);
        // The shutter opens and closes around the moment, so blur never shifts the movement. Where a loop jumps back to its
        // start, it does not reach across the jump: the picture would show both ends at once.
        const poseOf = (i: number) => {
          const time = moment + ((i + 0.5) / samples - 0.5) * shutter;
          return poseAt(moving, round ? time : Math.min(Math.max(time, 0), end));
        };
        await this.#paint(context, owner, poseOf, {
          width,
          height,
          samples,
          config,
          animation,
          ...(transparent === undefined ? {} : { transparent }),
          ...(signal && { signal }),
        });
        // Whoever takes the picture may need a while. Others can refine theirs until then.
        this.#host.yield(owner);
        yield {
          canvas: context.canvas,
          index,
          count: moments.length,
          time: index / fps,
          transparent: transparent ?? config.background.transparent,
        };
      }
    } finally {
      this.#host.yield(owner, width > TILE || height > TILE);
      this.invalidate();
    }
  }

  /** A picture as a file. Fails rather than falling back to another format or a lower quality. */
  async toBlob(options: StillOptions): Promise<Blob> {
    const type = options.type ?? 'image/png';
    const canvas = await this.still(options);
    const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, type, options.quality ?? 0.95));
    if (!blob) throw new Error('The picture could not be encoded.');
    if (blob.type !== type) throw new Error(`This browser cannot write ${type}. PNG always works.`);
    return blob;
  }

  dispose(): void {
    if (this.#disposed) return;
    this.#disposed = true;
    cancelAnimationFrame(this.#frame);
    this.#host.removeEventListener('lost', this.#lost);
    this.#host.removeEventListener('restored', this.#restored);
    this.#host.yield(this);
    this.#scene.dispose();
    this.onDraw = undefined;
    this.onContext = undefined;
    releaseHost();
  }
}
