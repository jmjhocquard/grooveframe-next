/** The selected sticker on the stage: its outline, a handle that turns it and one that moves it. */
import type { StickerConfig } from '@grooveframe/core';
import type { GrooveframeElement } from '@grooveframe/viewer';
import { type RefObject, useEffect, useState } from 'react';
import { type Plane, type Point, planeFrom } from './document/plane.js';
import { edit, finish, useConfig } from './store.js';

const clamp = (value: number, low: number, high: number) => Math.min(Math.max(value, low), high);
const round = (value: number) => Math.round(value * 10) / 10;
/** From the outline to the middle of a handle, and how far around that it can be taken. */
const STEM = 30;
const REACH = 22;

/** Where the face that carries the sticker lies on the screen. The element tells it for single points, which is enough. */
function find(stage: GrooveframeElement, side: 'front' | 'back', packed: boolean): Plane | undefined {
  const box = stage.getBoundingClientRect();
  const probe = (count: number) => {
    const pairs: [Point, Point][] = [];
    for (let i = 0; i < count; i++)
      for (let j = 0; j < count; j++) {
        const at: Point = [((i + 0.5) / count) * box.width, ((j + 0.5) / count) * box.height];
        const hit = stage.partsAt(box.left + at[0], box.top + at[1]).find((each) => {
          if (packed) return each.part === 'print' && each.slot === side;
          // Without a package the sticker lies on the record, which is measured from the same middle.
          const face = side === 'front' ? 'A' : 'B';
          return each.part === 'vinyl'
            ? each.side === face
            : each.part === 'print' && each.slot === `label${face}`;
        });
        if (hit) pairs.push([[hit.x, hit.y], at]);
      }
    return pairs;
  };
  const few = probe(7);
  // Where the face is small on the screen, a closer look.
  return planeFrom(few.length < 8 ? probe(20) : few);
}

/** The outline in millimetres on the face, against the clock from its upper right corner. */
function outline({ shape, x, y, width, height, rotation }: StickerConfig) {
  const angle = (rotation * Math.PI) / 180;
  const [c, s] = [Math.cos(angle), Math.sin(angle)];
  const place = (u: number, v: number): Point => [x + c * u - s * v, y + s * u + c * v];
  const [w, h] = [width / 2, (shape === 'circle' ? width : height) / 2];
  const edge =
    shape === 'circle'
      ? Array.from({ length: 48 }, (_, i) =>
          place(w * Math.cos((i / 24) * Math.PI), w * Math.sin((i / 24) * Math.PI)),
        )
      : [place(w, h), place(-w, h), place(-w, -h), place(w, -h)];
  return { edge, top: place(0, h), bottom: place(0, -h) };
}

export function HeldSticker({
  stage: ref,
  index,
  view,
}: {
  stage: RefObject<GrooveframeElement | null>;
  index: number;
  /** Changes with everything that moves the face on the screen. */
  view: string;
}) {
  const { stickers, packaging } = useConfig();
  const sticker = stickers[index];
  const [plane, setPlane] = useState<Plane>();
  const [box, setBox] = useState<readonly [number, number]>([0, 0]);
  useEffect(() => {
    const stage = ref.current;
    if (!stage) return;
    const observer = new ResizeObserver(() => setBox([stage.clientWidth, stage.clientHeight]));
    observer.observe(stage);
    return () => observer.disconnect();
  }, [ref]);
  const side = sticker?.surface;
  const packed = packaging.type !== 'none';
  // biome-ignore lint/correctness/useExhaustiveDependencies: the view and the size of the stage are triggers
  useEffect(() => {
    const stage = ref.current;
    if (!stage || !side) return;
    let current = true;
    // Where it was is no longer true. When only the turn has changed, the new place is known before the next picture.
    setPlane(undefined);
    // The stage gives the element its new view after this effect and in the same task. From then on `ready` means that view.
    void Promise.resolve()
      .then(() => stage.ready)
      .then(
        () => current && setPlane(find(stage, side, packed)),
        () => {},
      );
    return () => {
      current = false;
    };
  }, [ref, side, packed, view, box]);
  if (!sticker || !plane) return null;

  const { edge, top, bottom } = outline(sticker);
  const points = edge.map(plane.toScreen);
  const middle = plane.toScreen([sticker.x, sticker.y]);
  const beyond = (from: Point): readonly [foot: Point, tip: Point] => {
    const foot = plane.toScreen(from);
    const [dx, dy] = [foot[0] - middle[0], foot[1] - middle[1]];
    const far = Math.max(Math.hypot(dx, dy), 1e-6);
    return [foot, [foot[0] + (dx / far) * STEM, foot[1] + (dy / far) * STEM]];
  };
  const inside = ([, [x, y]]: readonly [Point, Point]) =>
    x > 12 && y > 12 && x < box[0] - 12 && y < box[1] - 12;
  const [above, below] = [beyond(top), beyond(bottom)];
  // Where there is no room above the sticker, the handles change places.
  const [turner, mover] = inside(above) || !inside(below) ? [above, below] : [below, above];

  const change = (part: Partial<StickerConfig>, gesture: string) =>
    edit(
      (c) => ({ ...c, stickers: c.stickers.map((each, i) => (i === index ? { ...each, ...part } : each)) }),
      gesture,
    );
  const drag = (event: React.PointerEvent, kind: 'moves' | 'turns') => {
    const stage = ref.current;
    if (event.button !== 0 || !stage) return;
    event.preventDefault();
    event.stopPropagation();
    const target = event.currentTarget;
    target.setPointerCapture(event.pointerId);
    const under = ({ clientX, clientY }: { clientX: number; clientY: number }) => {
      const { left, top } = stage.getBoundingClientRect();
      return plane.toFace([clientX - left, clientY - top]);
    };
    const from = under(event);
    const towards = ([x, y]: Point) => Math.atan2(y - sticker.y, x - sticker.x);
    const move = (event: Event) => {
      const at = under(event as PointerEvent);
      if (kind === 'moves')
        return change(
          {
            x: round(clamp(sticker.x + at[0] - from[0], -200, 200)),
            y: round(clamp(sticker.y + at[1] - from[1], -200, 200)),
          },
          `sticker ${index} moves`,
        );
      const by = ((towards(at) - towards(from)) * 180) / Math.PI;
      const turned = ((((sticker.rotation + by + 180) % 360) + 360) % 360) - 180;
      change(
        { rotation: (event as PointerEvent).shiftKey ? Math.round(turned / 15) * 15 : round(turned) },
        `sticker ${index} turns`,
      );
    };
    const leaving = new AbortController();
    const stop = () => {
      leaving.abort();
      finish();
    };
    const { signal } = leaving;
    target.addEventListener('pointermove', move, { signal });
    target.addEventListener('pointerup', stop, { signal });
    target.addEventListener('pointercancel', stop, { signal });
  };
  const shape = points.map((point) => point.map((v) => v.toFixed(1)).join(',')).join(' ');
  const at = ([x, y]: Point) => `translate(${x.toFixed(1)} ${y.toFixed(1)})`;
  const stem = ([foot, tip]: readonly [Point, Point]) => ({
    x1: foot[0],
    y1: foot[1],
    x2: tip[0],
    y2: tip[1],
  });
  return (
    // Hidden from screen readers: the arrow keys, comma and full stop do the same, and every number can be typed.
    <svg className="held" aria-hidden="true">
      <polygon className="rim under" points={shape} />
      <polygon className="rim" points={shape} />
      <line className="under" {...stem(turner)} />
      <line {...stem(turner)} />
      <line className="under" {...stem(mover)} />
      <line {...stem(mover)} />
      <polygon className="body" points={shape} onPointerDown={(event) => drag(event, 'moves')} />
      <g className="turner" transform={at(turner[1])} onPointerDown={(event) => drag(event, 'turns')}>
        <circle className="reach-of" r={REACH} />
        <circle r="11" />
        <path d="M5 1.5A5 5 0 1 1 3-4M3.5-7v3.5H0" />
      </g>
      <g className="mover" transform={at(mover[1])} onPointerDown={(event) => drag(event, 'moves')}>
        <circle className="reach-of" r={REACH} />
        <circle r="11" />
        <path d="M-6.5 0h13M0-6.5v13M-1.8-4.7 0-6.5l1.8 1.8M-1.8 4.7 0 6.5l1.8-1.8M-4.7-1.8-6.5 0l1.8 1.8M4.7-1.8 6.5 0l-1.8 1.8" />
      </g>
    </svg>
  );
}
