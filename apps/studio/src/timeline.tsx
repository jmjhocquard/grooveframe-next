/** The dock under the stage: playhead, and one line for each value that moves. Clips are dragged by body or end. */
import { basePose, type ClipConfig, type GrooveframeConfig } from '@grooveframe/core';
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { stageElement } from './stage.js';
import { edit, finish, say, useConfig } from './store.js';

type Target = ClipConfig['target'];
interface TargetInfo {
  readonly name: string;
  readonly factor: number;
  readonly unit: string;
  readonly low: number;
  readonly high: number;
  readonly step: number;
}
const share = { factor: 100, unit: '%', low: 0, high: 100, step: 1 };
export const TARGETS: Readonly<Record<Target, TargetInfo>> = {
  yaw: { name: 'Turn', factor: 1, unit: '°', low: -360, high: 360, step: 1 },
  pitch: { name: 'Tilt', factor: 1, unit: '°', low: -90, high: 90, step: 1 },
  spin: { name: 'Record turn', factor: 1, unit: '°', low: -1080, high: 1080, step: 1 },
  record: { name: 'Record out', ...share },
  inner: { name: 'Inner sleeve', ...share },
  open: { name: 'Opening', ...share },
  explode: { name: 'Exploded', ...share },
  zoom: { name: 'Zoom', factor: 100, unit: '%', low: 20, high: 600, step: 1 },
  panX: { name: 'Shift right', factor: 1, unit: 'mm', low: -300, high: 300, step: 1 },
  panY: { name: 'Shift up', factor: 1, unit: 'mm', low: -300, high: 300, step: 1 },
};

/** From where the scene has a value to somewhere worth seeing. */
export function firstMove(config: GrooveframeConfig, target: Target): { from: number; to: number } {
  const from = basePose(config)[target];
  const { factor, high } = TARGETS[target];
  if (target === 'yaw' || target === 'spin') return { from, to: from + 360 };
  if (target === 'zoom') return { from, to: from * 1.5 };
  return { from, to: factor === 100 ? (from > 0.5 ? 0 : 1) : Math.min(from + 30, high) };
}

const inWords = (value: number, target: Target): string => {
  const { factor, unit } = TARGETS[target];
  return `${(value * factor).toFixed(0)}${unit === '°' ? '' : ' '}${unit}`;
};

let chosen: number | undefined;
const listeners = new Set<() => void>();
const choose = (index: number | undefined) => {
  chosen = index;
  for (const each of listeners) each();
};
/** The clip whose values are shown. */
export const useClip = () =>
  [
    useSyncExternalStore(
      (listener) => {
        listeners.add(listener);
        return () => listeners.delete(listener);
      },
      () => chosen,
    ),
    choose,
  ] as const;

const round = (v: number) => Math.round(v * 20) / 20;
const change = (index: number, part: Partial<ClipConfig>, gesture?: string) =>
  edit(
    (c) => ({
      ...c,
      animation: {
        ...c.animation,
        clips: c.animation.clips.map((clip, i) => (i === index ? { ...clip, ...part } : clip)),
      },
    }),
    gesture,
  );

const narrow = () => matchMedia('(max-width: 760px)').matches;

/** `slim` leaves the playhead only. On a phone the clips fold away too, or little would be left of the product and its settings. */
export function Timeline({ slim }: { slim: boolean }) {
  const config = useConfig();
  const { animation } = config;
  const { duration, clips } = animation;
  const [time, setTime] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [current, pick] = useClip();
  const lane = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(() => !narrow());
  const [chosen, choose] = useState<Target>();
  useEffect(() => {
    let frame = 0;
    const follow = () => {
      try {
        const stage = stageElement();
        setTime(duration ? stage.currentTime % duration || (stage.currentTime ? duration : 0) : 0);
        setPlaying(stage.playing);
      } catch {
        // The stage is being replaced; the next frame finds the new one.
      }
      frame = requestAnimationFrame(follow);
    };
    frame = requestAnimationFrame(follow);
    return () => cancelAnimationFrame(frame);
  }, [duration]);

  const targets = [...new Set(clips.map(({ target }) => target))];
  const free = (Object.keys(TARGETS) as Target[]).filter((target) => !targets.includes(target));
  const next = chosen ?? free[0] ?? (targets[0] as Target);
  const add = (target: Target) => {
    const length = duration || 4;
    edit((c) => ({
      ...c,
      animation: {
        ...c.animation,
        duration: length,
        clips: [
          ...c.animation.clips,
          { target, start: 0, duration: length, ...firstMove(config, target), ease: 'smooth' },
        ],
      },
    }));
    pick(clips.length);
  };
  /** Follows the pointer from here until it is let go. */
  const drag = (event: React.PointerEvent, index: number, part: 'body' | 'start' | 'end') => {
    const clip = clips[index];
    const width = lane.current?.clientWidth ?? 1;
    if (!clip || event.button !== 0) return;
    event.preventDefault();
    event.stopPropagation();
    pick(index);
    const target = event.currentTarget as HTMLElement;
    target.setPointerCapture(event.pointerId);
    const from = event.clientX;
    const end = clip.start + clip.duration;
    const move = ({ clientX }: PointerEvent) => {
      const by = ((clientX - from) / width) * duration;
      const next =
        part === 'body'
          ? { start: round(Math.min(Math.max(clip.start + by, 0), Math.max(duration - clip.duration, 0))) }
          : part === 'start'
            ? { start: round(Math.min(Math.max(clip.start + by, 0), end - 0.05)) }
            : { duration: Math.max(round(Math.min(clip.duration + by, duration - clip.start)), 0.05) };
      change(
        index,
        part === 'start' && next.start !== undefined
          ? { start: next.start, duration: round(end - next.start) }
          : next,
        `clip ${index} ${part}`,
      );
    };
    const stop = () => {
      target.removeEventListener('pointermove', move);
      target.removeEventListener('pointerup', stop);
      target.removeEventListener('pointercancel', stop);
      finish();
    };
    target.addEventListener('pointermove', move);
    target.addEventListener('pointerup', stop);
    target.addEventListener('pointercancel', stop);
  };
  const seek = (seconds: number) => {
    const stage = stageElement();
    stage.pause();
    stage.currentTime = Math.min(Math.max(seconds, 0), duration);
    // At once, not with the next frame: otherwise the slider falls back and the event that ends a drag seeks back too.
    setTime(stage.currentTime);
  };
  const seconds = Math.ceil(duration);
  const folded = slim || !open;
  // Numbers need room between them, and a folded playhead on a phone is short.
  const most = narrow() ? (folded ? 4 : 13) : 20;
  const every = [1, 2, 5, 10, 20, 30, 60, 120].find((step) => seconds / step <= most) ?? 300;
  const playhead = (
    <div className="lane time" ref={lane}>
      <input
        type="range"
        min={0}
        max={duration}
        step={0.01}
        value={time}
        aria-label="Playhead"
        aria-valuetext={`${time.toFixed(2)} seconds`}
        onChange={(event) => seek(Number(event.target.value))}
      />
      {Array.from({ length: Math.floor(duration / every) + 1 }, (_, i) => i * every).map((at) => (
        <span key={at} className="second" style={{ left: `${(at / duration) * 100}%` }}>
          {at}
        </span>
      ))}
      <span className="head" style={{ left: `${(time / duration) * 100}%` }} />
    </div>
  );
  return (
    <section className="dock" aria-label="Timeline">
      <div className="transport">
        <button
          type="button"
          className="strong play"
          disabled={!duration || !clips.length}
          onClick={() => (playing ? stageElement().pause() : stageElement().play())}
        >
          <svg viewBox="0 0 12 12" aria-hidden="true">
            <path d={playing ? 'M2 1h3v10H2zM7 1h3v10H7z' : 'M2.5 1v10l8-5z'} />
          </svg>
          {playing ? 'Pause' : 'Play'}
        </button>
        <span className="clock">
          {time.toFixed(2)} / {duration.toFixed(2)} s
        </span>
        {folded && duration > 0 && playhead}
        {!slim && (
          <button
            type="button"
            className="fold-lanes"
            aria-expanded={open}
            aria-label="Timeline of clips"
            onClick={() => setOpen(!open)}
          >
            Clips
            <svg viewBox="0 0 12 12" aria-hidden="true">
              <path d={open ? 'm2.5 4.5 3.5 3.5 3.5-3.5' : 'm2.5 7.5 3.5-3.5 3.5 3.5'} />
            </svg>
          </button>
        )}
        {!folded && (
          <span className="adding">
            <label htmlFor="add-clip">Add a movement</label>
            <select id="add-clip" value={next} onChange={(event) => choose(event.target.value as Target)}>
              {[...free, ...targets].map((target) => (
                <option key={target} value={target}>
                  {TARGETS[target].name}
                </option>
              ))}
            </select>
            <button
              type="button"
              disabled={clips.length >= 64}
              onClick={() => {
                add(next);
                choose(undefined);
                say(`${TARGETS[next].name} added.`);
              }}
            >
              Add
            </button>
          </span>
        )}
      </div>
      {folded ? null : duration > 0 ? (
        <div className="lanes">
          <span className="name">Time</span>
          {playhead}
          {targets.map((target) => (
            <div key={target} className="line">
              <span className="name">{TARGETS[target].name}</span>
              <div className="lane">
                {clips.map((clip, i) =>
                  clip.target === target ? (
                    <button
                      // biome-ignore lint/suspicious/noArrayIndexKey: a clip has no other identity than its place
                      key={i}
                      type="button"
                      className="clip"
                      aria-pressed={current === i}
                      aria-label={`${TARGETS[target].name} from ${(clip.from * TARGETS[target].factor).toFixed(0)} to ${(clip.to * TARGETS[target].factor).toFixed(0)} ${TARGETS[target].unit}, starts at ${clip.start.toFixed(2)} and lasts ${clip.duration.toFixed(2)} seconds`}
                      style={{
                        left: `${(clip.start / duration) * 100}%`,
                        width: `${(clip.duration / duration) * 100}%`,
                      }}
                      onClick={() => pick(i)}
                      onPointerDown={(event) => drag(event, i, 'body')}
                      onKeyDown={(event) => {
                        const by = event.key === 'ArrowRight' ? 0.1 : event.key === 'ArrowLeft' ? -0.1 : 0;
                        if (!by) return;
                        event.preventDefault();
                        if (event.shiftKey)
                          change(i, {
                            duration: Math.max(
                              round(Math.min(clip.duration + by, duration - clip.start)),
                              0.05,
                            ),
                          });
                        else
                          change(i, {
                            start: round(
                              Math.min(Math.max(clip.start + by, 0), Math.max(duration - clip.duration, 0)),
                            ),
                          });
                      }}
                    >
                      <span className="grip" onPointerDown={(event) => drag(event, i, 'start')} />
                      <span className="reach" aria-hidden="true">
                        {[clip.from, clip.to].map((v) => inWords(v, target)).join(' to ')}
                      </span>
                      <span className="grip" onPointerDown={(event) => drag(event, i, 'end')} />
                    </button>
                  ) : null,
                )}
              </div>
            </div>
          ))}
        </div>
      ) : (
        <p className="hint nothing">
          Nothing moves yet. Choose a ready-made movement beside the stage, or add one here.
        </p>
      )}
    </section>
  );
}
