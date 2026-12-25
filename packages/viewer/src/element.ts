import type { GrooveframeConfig, GrooveframeInput, Issue, Pose } from '@grooveframe/core';
import type {
  PartHit,
  ProductView,
  SceneNote,
  SequenceFrame,
  SequenceOptions,
  StillOptions,
} from '@grooveframe/renderer';
import {
  fromShorthands,
  isObject,
  type Loose,
  loadConfig,
  merge,
  parseJson,
  resolveUrls,
  SHORTHANDS,
} from './input.js';
import { Pace } from './pace.js';
import { css } from './style.js';

type Runtime = typeof import('./runtime.js');

export interface GrooveframeEventMap {
  /** The configured product, images included, is on screen. */
  'grooveframe:ready': CustomEvent<{ config: GrooveframeConfig }>;
  /** Parts of the configuration were repaired, or an image could not be shown. The product still appears. */
  'grooveframe:notes': CustomEvent<{ issues: readonly Issue[]; notes: readonly SceneNote[] }>;
  /** Nothing can be shown. The fallback stays in place. */
  'grooveframe:error': CustomEvent<{ error: Error }>;
  'grooveframe:play': CustomEvent<null>;
  'grooveframe:pause': CustomEvent<null>;
  /** The visitor turned or zoomed the product. */
  'grooveframe:view': CustomEvent<{ yaw: number; pitch: number; zoom: number }>;
}

/** Words of the interface. Replace any of them, before or after elements are created. */
export interface GrooveframeLabels {
  name: string;
  hint: string;
  play: string;
  pause: string;
  left: string;
  right: string;
  up: string;
  down: string;
  closer: string;
  farther: string;
  reset: string;
}

const ICONS = {
  play: 'M8 5v14l11-7z',
  pause: 'M8 5v14M16 5v14',
  // A sleeve and an arrow that runs round it: a bent arrow alone means Undo and Redo to most people.
  left: 'M7 3h10v11H7zM4 15c1 3 4 5 8 5s7-2 8-5M4 15l-1 4M4 15l4 1.5',
  right: 'M7 3h10v11H7zM20 15c-1 3-4 5-8 5s-7-2-8-5M20 15l1 4M20 15l-4 1.5',
  up: 'M3 7h11v10H3zM15 4c3 1 5 4 5 8s-2 7-5 8M15 4l4-1M15 4l1.5 4',
  down: 'M3 7h11v10H3zM15 20c3-1 5-4 5-8s-2-7-5-8M15 20l4 1M15 20l1.5-4',
  closer: 'M10 4a6 6 0 1 0 0 12 6 6 0 0 0 0-12M20 20l-5.7-5.7M10 7.5v5M7.5 10h5',
  farther: 'M10 4a6 6 0 1 0 0 12 6 6 0 0 0 0-12M20 20l-5.7-5.7M7.5 10h5',
  reset: 'M4 12a8 8 0 1 0 3-6.2M4 4v5h5',
} as const;

const Base: typeof HTMLElement = globalThis.HTMLElement ?? (class {} as unknown as typeof HTMLElement);
const clamp = (value: number, low: number, high: number) => Math.min(Math.max(value, low), high);

/**
 * `<groove-frame>`: a configured record on any page. The configuration comes from the `config` property, from the `src` file
 * or from a JSON script inside the element, with shorthand attributes such as `front` laid on top.
 */
// biome-ignore lint/suspicious/noUnsafeDeclarationMerging: the interface below only adds typed overloads of methods that HTMLElement implements
export class GrooveframeElement extends Base {
  static readonly observedAttributes = [
    ...SHORTHANDS,
    'src',
    'alt',
    'poster',
    'interaction',
    'controls',
    'paused',
  ];
  static labels: GrooveframeLabels = {
    name: 'Vinyl record and its packaging',
    hint: 'Interactive 3D view. Arrow keys turn it, plus and minus zoom, Home resets.',
    play: 'Play animation',
    pause: 'Pause animation',
    left: 'Turn left',
    right: 'Turn right',
    up: 'Tilt up',
    down: 'Tilt down',
    closer: 'Zoom in',
    farther: 'Zoom out',
    reset: 'Reset view',
  };

  readonly #stage: HTMLDivElement;
  readonly #fallback: HTMLDivElement;
  readonly #hint: HTMLSpanElement;
  readonly #bar: HTMLDivElement;
  readonly #buttons = new Map<keyof typeof ICONS, HTMLButtonElement>();
  #canvas: HTMLCanvasElement | undefined;
  #runtime: Runtime | undefined;
  #view: ProductView | undefined;
  #given: GrooveframeInput | undefined;
  #parsed: GrooveframeConfig | undefined;
  #seen = false;
  #near = false;
  #watcher: IntersectionObserver | undefined;
  #sizes: ResizeObserver | undefined;
  #motion: MediaQueryList | undefined;
  #load: AbortController | undefined;
  #queued = false;
  #frame = 0;
  #last = 0;
  #time = 0;
  #playing = false;
  /** Whether to play, once the visitor or the page has said so. A new configuration does not override it. */
  #wish: boolean | undefined;
  /** An animation that plays once has reached its end. */
  #ended = false;
  /** The page has set the time since the last configuration was shown. */
  #placed = false;
  /** Images of the first configuration are in place. Until then the fallback stays and no animation runs. */
  #loaded = false;
  #pictures = 0;
  #lost = false;
  #turn = { yaw: 0, pitch: 0, zoom: 1 };
  #speed = 0;
  #goal: { yaw: number; pitch: number } | undefined;
  #drag: { id: number; x: number; y: number; at: number } | undefined;
  readonly #pace = new Pace();
  #ready = Promise.withResolvers<GrooveframeConfig>();
  /** Whether `#ready` has been resolved or rejected. */
  #settled = false;

  constructor() {
    super();
    const root = this.attachShadow({ mode: 'open' });
    const sheet = new CSSStyleSheet();
    sheet.replaceSync(css);
    root.adoptedStyleSheets = [sheet];
    const make = <K extends keyof HTMLElementTagNameMap>(tag: K, name: string) => {
      const element = document.createElement(tag);
      element.className = name;
      return element;
    };
    this.#stage = make('div', 'stage');
    this.#stage.part.add('stage');
    this.#fallback = make('div', 'fallback');
    this.#fallback.append(document.createElement('slot'));
    this.#hint = make('span', 'hint');
    this.#hint.id = 'hint';
    this.#bar = make('div', 'bar');
    this.#bar.part.add('controls');
    this.#stage.append(this.#fallback);
    root.append(this.#stage, this.#bar, this.#hint);
    this.#ready.promise.catch(() => {});
    this.#listen();
    // A framework may have set the property on the plain tag, before this class was there to take it.
    if (Object.hasOwn(this, 'config')) {
      const early = this.config as GrooveframeInput | undefined;
      Reflect.deleteProperty(this, 'config');
      this.config = early;
    }
  }

  /** The full configuration on show, or undefined while none has been read. Setting it takes a partial one. */
  get config(): GrooveframeConfig | undefined {
    return this.#parsed;
  }
  set config(value: GrooveframeInput | undefined) {
    this.#given = value;
    this.#queue();
  }

  /**
   * Resolves when the product is on screen with all its images. Rejects when it cannot be shown at all. After a change
   * of the configuration this is a new promise, for the new picture.
   */
  get ready(): Promise<GrooveframeConfig> {
    return this.#ready.promise;
  }

  get playing(): boolean {
    return this.#playing;
  }
  /** Second of the animation. */
  get currentTime(): number {
    return this.#time;
  }
  set currentTime(value: number) {
    if (!Number.isFinite(value)) return;
    this.#time = Math.max(value, 0);
    this.#placed = true;
    this.#place();
  }

  play(): void {
    this.#wish = true;
    this.#start();
  }
  pause(): void {
    this.#wish = false;
    this.#stop();
  }
  /** Turns and zooms relative to the configured view, in degrees. */
  turnTo(yaw: number, pitch = 0, zoom = 1): void {
    this.#speed = 0;
    this.#goal = undefined;
    this.#turn = { yaw, pitch: clamp(pitch, -70, 70), zoom: clamp(zoom, 0.5, 6) };
    this.#place();
  }

  /**
   * What lies under a point of the page, such as `event.clientX` and `event.clientY` of a click: every part from front to
   * back, with the place on it in millimetres from its centre. Empty beside the product, or while nothing is shown.
   */
  partsAt(clientX: number, clientY: number): PartHit[] {
    const box = this.#stage.getBoundingClientRect();
    const [x, y] = [(clientX - box.left) / box.width, (clientY - box.top) / box.height];
    if (!this.#view || !(x >= 0 && x <= 1 && y >= 0 && y <= 1)) return [];
    return this.#view.partsAt(x, y);
  }

  /** A picture of the present view, at any size, as a file. */
  async toBlob(options: StillOptions): Promise<Blob> {
    return (await this.#engine()).toBlob(options);
  }

  /** The pictures of an animation, one after the other, for `@grooveframe/export` or an encoder of your own. */
  async *sequence(options: SequenceOptions): AsyncGenerator<SequenceFrame, void, undefined> {
    yield* (await this.#engine()).sequence(options);
  }

  async #engine(): Promise<ProductView> {
    if (!this.isConnected) throw new Error('The element must be on the page to make a picture.');
    this.#wake();
    await this.ready;
    if (!this.#view) throw new Error('The element has been removed from the page.');
    return this.#view;
  }

  connectedCallback(): void {
    if (!this.#seen) this.#renew();
    if (!this.hasAttribute('role')) this.#name();
    this.#motion = matchMedia('(prefers-reduced-motion: reduce)');
    this.#motion.addEventListener('change', this.#onMotion);
    this.#sizes = new ResizeObserver(() => this.#measure());
    this.#sizes.observe(this);
    this.#watcher = new IntersectionObserver(
      (entries) => {
        this.#near = entries.at(-1)?.isIntersecting ?? false;
        if (this.#near) this.#wake();
        this.#run();
      },
      { rootMargin: '25%' },
    );
    this.#watcher.observe(this);
    if (this.getAttribute('loading') === 'eager') this.#wake();
    this.#poster();
  }

  disconnectedCallback(): void {
    this.#watcher?.disconnect();
    this.#sizes?.disconnect();
    this.#motion?.removeEventListener('change', this.#onMotion);
    this.#near = false;
    cancelAnimationFrame(this.#frame);
    this.#frame = 0;
    // Letting go would not be heard.
    this.#drag = undefined;
    this.#stage.classList.remove('dragging');
    // An element that is only being moved comes back within the same task and keeps its view.
    queueMicrotask(() => {
      if (!this.isConnected) this.#release();
    });
  }

  attributeChangedCallback(name: string, before: string | null, after: string | null): void {
    if (before === after) return;
    if (name === 'alt') this.#name();
    else if (name === 'poster') this.#poster();
    else if (name === 'interaction' || name === 'controls') this.#dress();
    else if (name === 'paused') {
      this.#wish = after === null;
      if (after === null) this.#start();
      else this.#stop();
    } else this.#queue();
  }

  /** Loads the engine and the configuration. Called when the element comes near the screen. */
  #wake(): void {
    if (this.#seen || !this.isConnected) return;
    this.#seen = true;
    this.#queue();
  }

  #release(): void {
    this.#load?.abort();
    this.#load = undefined;
    this.#view?.dispose();
    this.#view = undefined;
    this.#canvas?.remove();
    this.#canvas = undefined;
    this.#stage.classList.remove('shown');
    this.#name();
    this.#loaded = false;
    this.#lost = false;
    this.#seen = false;
    this.#fail(new Error('The element has been removed from the page.'));
  }

  #fail(error: Error): void {
    this.#ready.reject(error);
    this.#settled = true;
  }

  /** Starts a new promise once the last one is used up. */
  #renew(): void {
    if (!this.#settled) return;
    this.#settled = false;
    this.#ready = Promise.withResolvers();
    this.#ready.promise.catch(() => {});
  }

  /** Several changes in one go lead to one update. */
  #queue(): void {
    if (!this.#seen) return;
    this.#renew();
    if (this.#queued) return;
    this.#queued = true;
    queueMicrotask(() => {
      this.#queued = false;
      if (this.#seen && this.isConnected) this.#update();
    });
  }

  async #update(): Promise<void> {
    this.#load?.abort();
    const load = new AbortController();
    this.#load = load;
    try {
      const runtime = this.#runtime ?? (await import('./runtime.js'));
      this.#runtime = runtime;
      const input = await this.#read(runtime, load.signal);
      if (load.signal.aborted) return;
      const { config, issues: found } = runtime.parseConfig(input);
      const name = this.getAttribute('animation');
      const issues = [...found];
      if (name && !runtime.ANIMATION_NAMES.some((known) => known === name))
        issues.push({ path: 'animation', message: `there is no ready-made animation "${name}"` });
      // A browser can refuse a graphics context for a moment, for example while it clears away the page before.
      for (const wait of [250, 1000, 2500, 0]) {
        try {
          if (!this.#view) this.#open(runtime);
          break;
        } catch (reason) {
          if (!wait || !(reason instanceof Error && reason.name === 'NoContextError')) throw reason;
        }
        await new Promise((next) => setTimeout(next, wait));
        if (load.signal.aborted) return;
      }
      const [before, moved] = [JSON.stringify(this.#parsed?.animation), this.#moves];
      this.#parsed = config;
      this.#dress();
      this.#cue(JSON.stringify(config.animation) !== before, moved);
      const pose = this.#pose() as Pose;
      this.#label();
      this.#run();
      const view = this.#view as ProductView;
      // One slow image must not hold back all the others for long.
      const patience = setTimeout(() => this.#show(), 5000);
      try {
        await view.apply(config, pose);
      } finally {
        clearTimeout(patience);
      }
      if (load.signal.aborted) return;
      this.#show();
      await this.#shown(load.signal);
      const { notes } = view;
      if (load.signal.aborted) return;
      if (issues.length || notes.length) this.#tell('grooveframe:notes', { issues, notes });
      this.#ready.resolve(config);
      this.#settled = true;
      this.#tell('grooveframe:ready', { config });
    } catch (reason) {
      if (load.signal.aborted) return;
      const error = reason instanceof Error ? reason : new Error(String(reason));
      this.#fail(error);
      this.#tell('grooveframe:error', { error });
    }
  }

  /** Decides whether a configuration plays, and from where. */
  #cue(changed: boolean, moved: boolean): void {
    const wanted =
      this.#moves && (this.#wish ?? (!this.hasAttribute('paused') && !(this.#motion?.matches ?? false)));
    const before = this.#playing;
    if (changed && !this.#placed) {
      // Another animation starts at its beginning. One that was only looked at stays where it is.
      if (before || this.#ended || wanted) this.#time = 0;
      this.#ended = false;
      this.#playing = wanted;
    } else if (!moved || (this.#wish === undefined && (changed || !this.#ended))) {
      const animation = this.#parsed?.animation;
      this.#playing = wanted && Boolean(animation?.loop || this.#time < (animation?.duration ?? 0));
      if (changed) this.#ended = false;
    } else this.#playing &&= this.#moves;
    this.#placed = false;
    if (this.#playing !== before) this.#tell(this.#playing ? 'grooveframe:play' : 'grooveframe:pause', null);
  }

  async #read(runtime: Runtime, signal: AbortSignal): Promise<unknown> {
    const given = this.#given as Loose | undefined;
    const src = this.getAttribute('src');
    const inline = this.querySelector(':scope > script[type="application/json"]')?.textContent;
    if (!given && !src && !inline && document.readyState === 'loading') {
      // The tag may be here before the script inside it.
      await new Promise((next) => document.addEventListener('DOMContentLoaded', next, { once: true }));
      return signal.aborted ? {} : this.#read(runtime, signal);
    }
    let base: Loose = {};
    // As a mistake of the page it is reported like any other, not laid under the attributes.
    if (given !== undefined && !isObject(given)) return given;
    if (given) base = given;
    else if (src) base = await loadConfig(src, signal);
    else if (inline?.trim()) base = resolveUrls(parseJson(inline), document.baseURI);
    const short = fromShorthands((name) => this.getAttribute(name));
    const input = merge(base, resolveUrls(short, document.baseURI));
    const name = this.getAttribute('animation');
    if (!name) return input;
    // A ready-made animation follows from the scene: its size, its packaging and the view it starts from.
    const known = runtime.ANIMATION_NAMES.find((known) => known === name);
    const { config } = runtime.parseConfig(input);
    return known ? { ...input, animation: runtime.createAnimation(known, config) } : input;
  }

  #open(runtime: Runtime): void {
    const canvas = document.createElement('canvas');
    canvas.setAttribute('aria-hidden', 'true');
    const view = new runtime.ProductView(canvas);
    this.#canvas = canvas;
    this.#view = view;
    this.#stage.prepend(canvas);
    view.onDraw = () => {
      this.#pictures++;
      if (!this.#loaded || this.#stage.classList.contains('shown')) return;
      this.#stage.classList.add('shown');
      this.#name();
    };
    view.onContext = (lost) => {
      this.#lost = lost;
    };
    this.#measure();
  }

  /** From now on the fallback may give way to the picture. */
  #show(): void {
    if (this.#loaded) return;
    this.#loaded = true;
    this.#view?.invalidate();
  }

  /** Waits for the next picture. A page in the background draws nothing, and is not waited for. */
  async #shown(signal: AbortSignal): Promise<void> {
    const before = this.#pictures;
    let lost = 0;
    while (this.isConnected && !document.hidden && !signal.aborted && this.#pictures === before) {
      lost = this.#lost ? lost + 1 : 0;
      if (lost > 600) throw new Error('The graphics context was lost and has not come back.');
      await new Promise((next) => setTimeout(next, 16));
    }
  }

  #measure(scale = this.#frame ? this.#pace.scale : 1): void {
    if (!this.#view) return;
    // Not the box on screen: that one follows transforms, for example while a dialog grows to its size.
    const style = getComputedStyle(this.#stage);
    const [width, height] = [Number.parseFloat(style.width), Number.parseFloat(style.height)];
    if (!(width > 0 && height > 0) || !this.#stage.clientWidth) return;
    // Beyond two device pixels per CSS pixel nobody sees a difference, but every one costs time.
    const ratio = Math.min(globalThis.devicePixelRatio || 1, 2) * scale;
    this.#view.resize(width * ratio, height * ratio);
  }

  get #moves(): boolean {
    const animation = this.#parsed?.animation;
    return animation !== undefined && animation.duration > 0 && animation.clips.length > 0;
  }

  #start(): void {
    // Before the configuration is read, the wish is kept for it.
    if (this.#playing || !this.#moves) return;
    this.#playing = true;
    this.#ended = false;
    const animation = this.#parsed?.animation;
    if (animation && !animation.loop && this.#time >= animation.duration) this.#time = 0;
    this.#label();
    this.#tell('grooveframe:play', null);
    this.#run();
  }
  #stop(): void {
    if (!this.#playing) return;
    this.#playing = false;
    this.#label();
    this.#tell('grooveframe:pause', null);
    this.#settle();
  }
  readonly #onMotion = () => {
    if (this.#motion?.matches && this.#wish === undefined) this.#stop();
  };

  /** Keeps drawing while something moves and can be seen. */
  #run(): void {
    if (this.#frame || !this.#near || !this.#view) return;
    if (!(this.#playing && this.#moves) && !this.#speed && !this.#goal) return;
    this.#last = 0;
    if (this.#pace.scale < 1) this.#measure(this.#pace.scale);
    const step = (now: number) => {
      this.#frame = 0;
      const elapsed = this.#last ? now - this.#last : 16;
      this.#last = now;
      if (this.#pace.step(elapsed)) this.#measure(this.#pace.scale);
      // After a pause in drawing, carry on from where it was.
      const seconds = Math.min(elapsed, 100) / 1000;
      const animation = this.#parsed?.animation;
      let going = false;
      if (this.#playing && this.#moves && !this.#loaded) going = true;
      else if (this.#playing && this.#moves && animation) {
        this.#time += seconds;
        // Within the animation, so that it goes on from the same picture when it becomes longer or stops repeating.
        if (animation.loop) this.#time %= animation.duration;
        going = animation.loop || this.#time < animation.duration;
        if (!going) {
          this.#time = animation.duration;
          this.#ended = true;
          this.#stop();
        }
      }
      if (this.#speed && !this.#drag) {
        this.#turn.yaw += this.#speed * seconds;
        this.#speed *= Math.exp(-seconds * 4);
        if (Math.abs(this.#speed) < 1) {
          this.#speed = 0;
          this.#tell('grooveframe:view', { ...this.#turn });
        } else going = true;
      }
      if (this.#goal) {
        const share = 1 - Math.exp(-seconds * 9);
        const [dy, dp] = [this.#goal.yaw - this.#turn.yaw, this.#goal.pitch - this.#turn.pitch];
        this.#turn.yaw += dy * share;
        this.#turn.pitch += dp * share;
        if (Math.abs(dy) + Math.abs(dp) < 0.02) this.#goal = undefined;
        else going = true;
      }
      this.#place();
      if (going && this.#near && this.isConnected) this.#frame = requestAnimationFrame(step);
      else if (!going) this.#settle();
    };
    this.#frame = requestAnimationFrame(step);
  }

  /** At rest every pixel is drawn, however slow the device. */
  #settle(): void {
    if (this.#pace.scale < 1) this.#measure(1);
  }

  #place(): void {
    const pose = this.#pose();
    if (pose) this.#view?.setPose(pose);
  }

  /** The configured pose at the present moment, as turned by the visitor. */
  #pose(): Pose | undefined {
    if (!this.#runtime || !this.#parsed) return undefined;
    const { basePose, poseAt } = this.#runtime;
    const pose: Pose = this.#moves ? poseAt(this.#parsed, this.#time) : basePose(this.#parsed);
    return {
      ...pose,
      yaw: pose.yaw + this.#turn.yaw,
      pitch: clamp(pose.pitch + this.#turn.pitch, -85, 85),
      zoom: pose.zoom * this.#turn.zoom,
    };
  }

  get #interaction(): 'drag' | 'follow' | 'none' {
    const value = this.getAttribute('interaction');
    return value === 'follow' || value === 'none' ? value : 'drag';
  }

  #moved(): void {
    this.#place();
    this.#tell('grooveframe:view', { ...this.#turn });
  }

  #listen(): void {
    const stage = this.#stage;
    stage.addEventListener('pointerdown', (event) => {
      if (this.#interaction !== 'drag' || event.button !== 0 || !this.#view || this.#drag) return;
      this.#drag = { id: event.pointerId, x: event.clientX, y: event.clientY, at: event.timeStamp };
      this.#speed = 0;
      this.#goal = undefined;
      stage.setPointerCapture(event.pointerId);
      stage.classList.add('dragging');
    });
    stage.addEventListener('pointermove', (event) => {
      if (this.#interaction === 'follow' && event.pointerType === 'mouse' && !this.#motion?.matches) {
        const box = stage.getBoundingClientRect();
        this.#goal = {
          yaw: ((event.clientX - box.left) / box.width - 0.5) * 36,
          pitch: ((event.clientY - box.top) / box.height - 0.5) * 22,
        };
        this.#run();
        return;
      }
      const drag = this.#drag;
      if (!drag || drag.id !== event.pointerId) return;
      // A full turn takes about two widths of the element.
      const degrees = 180 / Math.max(stage.clientWidth, 1);
      const dx = (event.clientX - drag.x) * degrees;
      const seconds = Math.max(event.timeStamp - drag.at, 1) / 1000;
      this.#turn.yaw += dx;
      this.#turn.pitch = clamp(this.#turn.pitch + (event.clientY - drag.y) * degrees, -70, 70);
      this.#speed = this.#motion?.matches ? 0 : clamp(0.6 * this.#speed + (0.4 * dx) / seconds, -500, 500);
      Object.assign(drag, { x: event.clientX, y: event.clientY, at: event.timeStamp });
      this.#moved();
    });
    const end = (event: PointerEvent) => {
      if (this.#drag?.id !== event.pointerId) return;
      // Held still before letting go: no swing.
      if (event.type !== 'pointerup' || event.timeStamp - this.#drag.at > 60) this.#speed = 0;
      this.#drag = undefined;
      stage.classList.remove('dragging');
      this.#run();
    };
    stage.addEventListener('pointerup', end);
    stage.addEventListener('pointercancel', end);
    stage.addEventListener('lostpointercapture', end);
    stage.addEventListener('pointerleave', () => {
      if (this.#interaction !== 'follow') return;
      this.#goal = { yaw: 0, pitch: 0 };
      this.#run();
    });
    stage.addEventListener('keydown', (event) => {
      if (event.altKey || event.ctrlKey || event.metaKey || this.#interaction === 'none') return;
      const turn = this.#turn;
      const step = event.shiftKey ? 45 : 9;
      if (event.key === 'ArrowLeft') turn.yaw -= step;
      else if (event.key === 'ArrowRight') turn.yaw += step;
      else if (event.key === 'ArrowUp') turn.pitch = clamp(turn.pitch - step, -70, 70);
      else if (event.key === 'ArrowDown') turn.pitch = clamp(turn.pitch + step, -70, 70);
      else if (event.key === '+' || event.key === '=') turn.zoom = Math.min(turn.zoom * 1.2, 6);
      else if (event.key === '-') turn.zoom = Math.max(turn.zoom / 1.2, 0.5);
      else if (event.key === 'Home') this.#turn = { yaw: 0, pitch: 0, zoom: 1 };
      else return;
      event.preventDefault();
      this.#speed = 0;
      this.#goal = undefined;
      this.#moved();
    });
  }

  /** Shows the controls that make sense for what is on show. */
  #dress(): void {
    const interactive = this.#interaction !== 'none' && this.#parsed !== undefined;
    if (interactive) this.#stage.tabIndex = 0;
    else this.#stage.removeAttribute('tabindex');
    const mode = this.getAttribute('controls');
    const wanted: (keyof typeof ICONS)[] = [];
    if (mode !== 'none' && this.#parsed) {
      if (this.#moves) wanted.push('play');
      // Nothing must depend on dragging. Zooming does not, so its buttons are an extra.
      if (this.#interaction === 'drag')
        wanted.push(
          'left',
          'right',
          'up',
          'down',
          ...(mode === 'full' ? (['closer', 'farther'] as const) : []),
          'reset',
        );
    }
    this.#bar.classList.toggle('always', mode === 'always' || mode === 'full');
    for (const [name, button] of this.#buttons) {
      if (wanted.includes(name)) continue;
      button.remove();
      this.#buttons.delete(name);
    }
    for (const name of wanted) if (!this.#buttons.has(name)) this.#buttons.set(name, this.#button(name));
    const buttons = wanted.map((name) => this.#buttons.get(name) as HTMLButtonElement);
    // Putting a button where it already is would take the keyboard focus from it.
    if (buttons.some((button, i) => this.#bar.children[i] !== button)) this.#bar.append(...buttons);
    this.#label();
    this.#name();
  }

  #button(name: keyof typeof ICONS): HTMLButtonElement {
    const button = document.createElement('button');
    button.type = 'button';
    button.part.add('button');
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('aria-hidden', 'true');
    svg.append(document.createElementNS('http://www.w3.org/2000/svg', 'path'));
    button.append(svg);
    button.addEventListener('click', () => {
      if (name === 'play') {
        if (this.#playing) this.pause();
        else this.play();
        return;
      }
      this.#speed = 0;
      const turn = this.#turn;
      if (name === 'left') turn.yaw -= 30;
      else if (name === 'right') turn.yaw += 30;
      else if (name === 'up') turn.pitch = clamp(turn.pitch - 15, -70, 70);
      else if (name === 'down') turn.pitch = clamp(turn.pitch + 15, -70, 70);
      else if (name === 'closer') turn.zoom = Math.min(turn.zoom * 1.2, 6);
      else if (name === 'farther') turn.zoom = Math.max(turn.zoom / 1.2, 0.5);
      else this.#turn = { yaw: 0, pitch: 0, zoom: 1 };
      this.#moved();
    });
    return button;
  }

  #label(): void {
    const labels = (this.constructor as typeof GrooveframeElement).labels;
    for (const [name, button] of this.#buttons) {
      const shown = name === 'play' && this.#playing ? 'pause' : name;
      const text = labels[shown];
      if (button.getAttribute('aria-label') === text) continue;
      button.setAttribute('aria-label', text);
      button.title = text;
      button.querySelector('path')?.setAttribute('d', ICONS[shown]);
    }
  }

  #name(): void {
    const labels = (this.constructor as typeof GrooveframeElement).labels;
    const interactive = this.#stage.hasAttribute('tabindex');
    // Inside a picture nothing is read out, so it is one only when the fallback is gone.
    const picture = !interactive && this.#stage.classList.contains('shown');
    this.#stage.setAttribute('role', picture ? 'img' : 'group');
    this.#stage.setAttribute('aria-label', this.getAttribute('alt') || labels.name);
    this.#hint.textContent = interactive ? labels.hint : '';
    if (interactive) this.#stage.setAttribute('aria-describedby', 'hint');
    else this.#stage.removeAttribute('aria-describedby');
  }

  #poster(): void {
    this.#fallback.querySelector('img')?.remove();
    const poster = this.getAttribute('poster');
    if (!poster) return;
    const image = document.createElement('img');
    image.alt = '';
    image.src = poster;
    this.#fallback.prepend(image);
  }

  #tell<K extends keyof GrooveframeEventMap>(name: K, detail: GrooveframeEventMap[K]['detail']): void {
    this.dispatchEvent(new CustomEvent(name, { detail, bubbles: true, composed: true }));
  }
}

type AnyEventMap = Omit<HTMLElementEventMap, keyof GrooveframeEventMap> & GrooveframeEventMap;

export interface GrooveframeElement {
  addEventListener<K extends keyof AnyEventMap>(
    type: K,
    listener: (this: GrooveframeElement, event: AnyEventMap[K]) => void,
    options?: boolean | AddEventListenerOptions,
  ): void;
  addEventListener(
    type: string,
    listener: EventListenerOrEventListenerObject | null,
    options?: boolean | AddEventListenerOptions,
  ): void;
  removeEventListener<K extends keyof AnyEventMap>(
    type: K,
    listener: (this: GrooveframeElement, event: AnyEventMap[K]) => void,
    options?: boolean | EventListenerOptions,
  ): void;
  removeEventListener(
    type: string,
    listener: EventListenerOrEventListenerObject | null,
    options?: boolean | EventListenerOptions,
  ): void;
}

declare global {
  interface HTMLElementTagNameMap {
    'groove-frame': GrooveframeElement;
  }
}
