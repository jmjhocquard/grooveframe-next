/** The product, through the public element only. Dragging turns it, or moves the selected sticker; a click selects. */
import { basePose, type GrooveframeConfig, type GrooveframeInput } from '@grooveframe/core';
import { defineGrooveframe, type GrooveframeElement, type PartHit } from '@grooveframe/viewer';
import { useEffect, useMemo, useRef, useState } from 'react';
import { withAddresses } from './document/project.js';
import { faceId, lookAt, type Selection } from './document/selection.js';
import { HeldSticker } from './held.js';
import {
  edit,
  type Frame,
  getState,
  heldImages,
  opened,
  say,
  select,
  showFinal,
  useConfig,
  useStudio,
} from './store.js';

defineGrooveframe();

interface Turn {
  readonly yaw: number;
  readonly pitch: number;
  readonly zoom: number;
}
const STRAIGHT: Turn = { yaw: 0, pitch: 0, zoom: 1 };
const clamp = (value: number, low: number, high: number) => Math.min(Math.max(value, low), high);

/**
 * Turning without dragging. The element can show such buttons itself, but on the picture; here they stand below it, so that
 * nothing covers the product. Where there is little room they fold away.
 */
const STEPS: readonly (readonly [name: string, by: Turn, drawing: string])[] = [
  [
    'Turn left',
    { yaw: -30, pitch: 0, zoom: 1 },
    'M7 3h10v11H7zM4 15c1 3 4 5 8 5s7-2 8-5M4 15l-1 4M4 15l4 1.5',
  ],
  [
    'Turn right',
    { yaw: 30, pitch: 0, zoom: 1 },
    'M7 3h10v11H7zM20 15c-1 3-4 5-8 5s-7-2-8-5M20 15l1 4M20 15l-4 1.5',
  ],
  ['Tilt up', { yaw: 0, pitch: -15, zoom: 1 }, 'M3 7h11v10H3zM15 4c3 1 5 4 5 8s-2 7-5 8M15 4l4-1M15 4l1.5 4'],
  [
    'Tilt down',
    { yaw: 0, pitch: 15, zoom: 1 },
    'M3 7h11v10H3zM15 20c3-1 5-4 5-8s-2-7-5-8M15 20l4 1M15 20l1.5-4',
  ],
  [
    'Zoom out',
    { yaw: 0, pitch: 0, zoom: 1 / 1.2 },
    'M10 4a6 6 0 1 0 0 12 6 6 0 0 0 0-12M20 20l-5.7-5.7M7.5 10h5',
  ],
  [
    'Zoom in',
    { yaw: 0, pitch: 0, zoom: 1.2 },
    'M10 4a6 6 0 1 0 0 12 6 6 0 0 0 0-12M20 20l-5.7-5.7M10 7.5v5M7.5 10h5',
  ],
];

let element: GrooveframeElement | null = null;
/** The element on the page, for pictures and for the playhead. */
export const stageElement = (): GrooveframeElement => {
  if (!element) throw new Error('The stage is not ready yet.');
  return element;
};

/** Plays the document's movement from its start. */
export function playFromStart(): void {
  // The configuration reaches the element in an effect, which React runs before the next task. From then on the element
  // knows the wish to play, and a pause pressed before the picture is ready still counts.
  setTimeout(() => {
    const stage = stageElement();
    stage.currentTime = 0;
    stage.play();
  });
}

/** What the engine is given: images with addresses, and while a part is edited, a view that shows it. */
export function stageConfig(
  config: GrooveframeConfig,
  selected: Selection,
  finalView: boolean,
  opened = false,
  frame?: Frame,
): GrooveframeInput {
  const look = opened || !finalView ? lookAt(selected, config, opened) : undefined;
  const shown: GrooveframeConfig = look
    ? {
        ...config,
        camera: look.camera,
        pose: {
          ...(Object.fromEntries(
            Object.keys(config.pose).map((key) => [key, null]),
          ) as GrooveframeConfig['pose']),
          ...look.pose,
        },
        // A record in its film cannot come out to be looked at.
        film: {
          ...config.film,
          enabled:
            config.film.enabled &&
            !opened &&
            !/^(record|inner|face:(label|disc|inner|inside))/.test(selected),
        },
        animation: { ...config.animation, duration: 0, clips: [] },
      }
    : selected === 'motion' || selected === 'export'
      ? frame
        ? { ...config, background: { ...config.background, transparent: frame.transparent } }
        : config
      : { ...config, animation: { ...config.animation, duration: 0, clips: [] } };
  return withAddresses(shown as GrooveframeInput, (hash) => heldImages().get(hash)?.address);
}

const selectionOf = (hit: PartHit): Selection | undefined => {
  if (hit.part === 'sticker') return `sticker:${hit.sticker}`;
  if (hit.part === 'vinyl') return `record:${hit.record}`;
  if (hit.part === 'print') return `face:${faceId(hit.slot, hit.record)}`;
  return undefined;
};

export function Stage() {
  const config = useConfig();
  const selected = useStudio((state) => state.selected);
  const finalView = useStudio((state) => state.finalView);
  const open = useStudio((state) => state.opened);
  const asked = useStudio((state) => state.frame);
  const frame = selected === 'export' ? asked : undefined;
  const fixed = frame?.fixed ?? false;
  const ref = useRef<GrooveframeElement>(null);
  const place = useRef<HTMLDivElement>(null);
  const covered = useStudio(({ proof }) => proof) && selected.startsWith('face:');
  const [notes, setNotes] = useState<readonly string[]>([]);
  const [turned, setTurned] = useState<Turn>(STRAIGHT);
  const [turning, setTurning] = useState(false);
  const turn = useRef<Turn>(STRAIGHT);
  // Two selections with the same view must not count as a change.
  const input = JSON.stringify(stageConfig(config, selected, finalView, open, frame));
  useEffect(() => {
    const stage = ref.current;
    if (!stage) return;
    // A movement that is being edited goes on from where it is, instead of from its start.
    const { currentTime } = stage;
    stage.config = JSON.parse(input);
    stage.currentTime = currentTime;
  }, [input]);
  // Another part, another view: what was turned by hand belonged to the last one.
  const id = useStudio((state) => state.id);
  const view = JSON.stringify([id, selected, finalView, open, fixed]);
  // biome-ignore lint/correctness/useExhaustiveDependencies: `view` is the trigger
  useEffect(() => {
    turn.current = STRAIGHT;
    setTurned(STRAIGHT);
    ref.current?.turnTo(0, 0, 1);
  }, [view]);
  // A copy of a project looks the same, so nothing is drawn anew; it is on the stage all the same.
  // biome-ignore lint/correctness/useExhaustiveDependencies: `id` is the trigger
  useEffect(() => {
    void ref.current?.ready.then(opened, opened);
  }, [id]);
  const turnTo = (next: Turn) => {
    turn.current = next;
    setTurned(next);
    ref.current?.turnTo(next.yaw, next.pitch, next.zoom);
  };
  const turnBy = ({ yaw, pitch, zoom }: Turn) => {
    const now = turn.current;
    const next = {
      yaw: now.yaw + yaw,
      pitch: clamp(now.pitch + pitch, -70, 70),
      zoom: clamp(now.zoom * zoom, 0.5, 6),
    };
    turnTo(next.yaw || next.pitch || Math.abs(next.zoom - 1) > 0.001 ? next : STRAIGHT);
  };
  const keep = () => {
    edit((c) => {
      const base = basePose(c);
      const { yaw, pitch, zoom } = turn.current;
      const round = (v: number) => Math.round(v * 100) / 100;
      return {
        ...c,
        pose: {
          ...c.pose,
          yaw: round(base.yaw + yaw),
          pitch: round(clamp(base.pitch + pitch, -85, 85)),
          zoom: round(base.zoom * zoom),
        },
      };
    });
    turnTo(STRAIGHT);
  };
  useEffect(() => {
    if (selected === 'export') ref.current?.pause();
  }, [selected]);
  const looks = useMemo(() => Boolean(lookAt(selected, config)), [selected, config]);
  const [kind, which] = selected.split(':');

  useEffect(() => {
    const stage = ref.current as GrooveframeElement;
    element = stage;
    const onNotes = ({ detail }: CustomEvent<{ notes: readonly { message: string }[] }>) =>
      setNotes(detail.notes.map(({ message }) => message));
    const onReady = () => stage.setAttribute('data-shown', '');
    const onError = ({ detail }: CustomEvent<{ error: Error }>) => say(detail.error.message, true);
    const onView = ({ detail }: CustomEvent<Turn>) => {
      const { yaw, pitch, zoom } = detail;
      turn.current = yaw || pitch || zoom !== 1 ? { yaw, pitch, zoom } : STRAIGHT;
      setTurned(turn.current);
    };
    const wheel = (event: WheelEvent) => {
      event.preventDefault();
      // A video does not follow how the product was turned here, so it is not turned.
      if (getState().selected === 'export' && getState().frame?.fixed) return;
      const { yaw, pitch, zoom } = turn.current;
      turn.current = {
        yaw,
        pitch,
        zoom: clamp(zoom * Math.exp(-event.deltaY * (event.deltaMode ? 0.05 : 0.0015)), 0.5, 6),
      };
      setTurned(turn.current);
      stage.turnTo(yaw, pitch, turn.current.zoom);
    };
    let press: { x: number; y: number } | undefined;
    const down = (event: PointerEvent) => {
      if (event.button === 0) press = { x: event.clientX, y: event.clientY };
    };
    const up = (event: PointerEvent) => {
      const was = press;
      press = undefined;
      if (!was || Math.hypot(event.clientX - was.x, event.clientY - was.y) > 5) return;
      const hit = stage.partsAt(event.clientX, event.clientY).find((each) => each.part !== 'board');
      const target = hit && selectionOf(hit);
      // What was clicked is in view already, so the view stays.
      if (target) select(target, { finalView: getState().finalView });
    };
    // While a sticker is selected, the keys that turn the product move the sticker instead.
    const nudge = (event: KeyboardEvent) => {
      const [kind, which] = getState().selected.split(':');
      const index = Number(which);
      const own = kind === 'sticker' && getState().history.present.config.stickers[index];
      if (!own || event.ctrlKey || event.metaKey || event.altKey) return;
      const step = event.shiftKey ? 10 : 1;
      const by: Record<string, [number, number, number]> = {
        ArrowLeft: [-step, 0, 0],
        ArrowRight: [step, 0, 0],
        ArrowUp: [0, step, 0],
        ArrowDown: [0, -step, 0],
        ',': [0, 0, step],
        '.': [0, 0, -step],
      };
      const change = by[event.key];
      if (!change) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      const round = (v: number) => Math.round(v * 10) / 10;
      const moved = {
        ...own,
        x: round(clamp(own.x + change[0], -200, 200)),
        y: round(clamp(own.y + change[1], -200, 200)),
        rotation: ((round(own.rotation + change[2]) + 540) % 360) - 180,
      };
      edit((c) => ({ ...c, stickers: c.stickers.map((each, i) => (i === index ? moved : each)) }));
    };
    const cancel = () => {
      press = undefined;
    };
    const leaving = new AbortController();
    const { signal } = leaving;
    stage.addEventListener('grooveframe:notes', onNotes, { signal });
    stage.addEventListener('grooveframe:ready', onReady, { signal });
    stage.addEventListener('grooveframe:error', onError, { signal });
    stage.addEventListener('grooveframe:view', onView, { signal });
    // The handles of a sticker lie on the element, not in it.
    place.current?.addEventListener('wheel', wheel, { passive: false, signal });
    stage.addEventListener('pointerdown', down, { capture: true, signal });
    stage.addEventListener('keydown', nudge, { capture: true, signal });
    stage.addEventListener('pointerup', up, { signal });
    stage.addEventListener('pointercancel', cancel, { signal });
    return () => {
      element = null;
      leaving.abort();
    };
  }, []);
  // Notes belong to one picture; the next one brings its own.
  // biome-ignore lint/correctness/useExhaustiveDependencies: `input` is the trigger
  useEffect(() => setNotes([]), [input]);

  return (
    <>
      <div
        ref={place}
        className={frame ? 'stage framed' : 'stage'}
        style={
          {
            '--backdrop': config.background.color,
            ...(frame && { '--ratio': frame.width / frame.height }),
          } as React.CSSProperties
        }
      >
        <groove-frame
          ref={ref}
          className={frame?.transparent ? 'clear' : ''}
          loading="eager"
          controls="none"
          interaction={fixed ? 'none' : 'drag'}
          alt="The record as configured"
        />
        {kind === 'sticker' && (
          <HeldSticker
            key={which}
            stage={ref}
            index={Number(which)}
            view={JSON.stringify([
              view,
              turned,
              config.size,
              config.packaging,
              config.film,
              config.camera,
              config.pose,
            ])}
          />
        )}
        <p className="notes" aria-live="polite">
          {notes.join(' ')}
        </p>
      </div>
      {!covered && (
        <div className="tools">
          <div>
            {looks && (
              <fieldset className="views">
                <legend className="hidden">Look at</legend>
                <span aria-hidden="true">Look at</span>
                <button type="button" aria-pressed={!finalView} onClick={() => showFinal(false)}>
                  This part
                </button>
                <button type="button" aria-pressed={finalView} onClick={() => showFinal(true)}>
                  Whole scene
                </button>
              </fieldset>
            )}
            {frame ? (
              <p className="framing">{frame.words}</p>
            ) : (
              !looks && turned === STRAIGHT && <p className="framing">Drag the product to turn it.</p>
            )}
            {turned !== STRAIGHT && (
              <div className="turned">
                <button type="button" onClick={() => turnTo(STRAIGHT)}>
                  Turn back
                </button>
                {(finalView || !looks) && !open && (
                  <button type="button" onClick={keep}>
                    Keep this view
                  </button>
                )}
              </div>
            )}
            {!fixed && (
              <fieldset className={turning ? 'turns shown' : 'turns'}>
                <legend className="hidden">Turn the product</legend>
                {STEPS.map(([name, by, drawing]) => (
                  <button
                    key={name}
                    type="button"
                    className="icon"
                    aria-label={name}
                    title={name}
                    onClick={() => turnBy(by)}
                  >
                    <svg viewBox="0 0 24 24" aria-hidden="true">
                      <path d={drawing} />
                    </svg>
                  </button>
                ))}
                {/* Only where there is little room: it brings the others up and puts them away. */}
                <button
                  type="button"
                  className="icon more"
                  aria-expanded={turning}
                  aria-label="Buttons to turn and zoom"
                  onClick={() => setTurning(!turning)}
                >
                  <svg viewBox="0 0 24 24" aria-hidden="true">
                    <path d={turning ? 'M6 6l12 12M18 6L6 18' : (STEPS[0]?.[2] ?? '')} />
                  </svg>
                </button>
              </fieldset>
            )}
          </div>
        </div>
      )}
    </>
  );
}

/** The pose that the scene rests in, for controls that show a value which follows the camera. */
export const restingPose = (config: GrooveframeConfig) => basePose(config);

declare module 'react' {
  namespace JSX {
    interface IntrinsicElements {
      'groove-frame': React.HTMLAttributes<HTMLElement> & {
        ref?: React.Ref<GrooveframeElement>;
        loading?: 'lazy' | 'eager';
        controls?: 'auto' | 'always' | 'none';
        interaction?: 'drag' | 'follow' | 'none';
        alt?: string;
      };
    }
  }
}
