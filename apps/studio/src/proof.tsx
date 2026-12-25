/** One surface flat on the stage, to place its image by hand. What the surface cuts off stays visible, dimmed. */
import type { Artwork } from '@grooveframe/core';
import { recordDimensions } from '@grooveframe/core/internal';
import { useEffect, useRef, useState } from 'react';
import { BLEED, covers, foldOf, SAFE } from './document/guides.js';
import { artOf, type FaceId, faceName, faceOf, withArt } from './document/selection.js';
import { areaOf, imageStyle, placing, useHeld } from './flat.js';
import { edit, finish, showProof, useConfig } from './store.js';

const clamp = (value: number, low: number, high: number) => Math.min(Math.max(value, low), high);
const round = (value: number, digits: number) => Number(value.toFixed(digits));

/** Stays as it was from one surface to the next. */
let guided = false;

export function Proof({ face }: { face: FaceId }) {
  const config = useConfig();
  const { slot, record = 0 } = faceOf(face);
  const art = artOf(config, face);
  const image = useHeld(art?.src);
  const area = areaOf(config, slot);
  const sheet = useRef<HTMLDivElement>(null);
  const [guides, setGuides] = useState(guided);
  const showGuides = (on: boolean) => {
    guided = on;
    setGuides(on);
  };
  const place = (part: Partial<Artwork>, gesture?: string) =>
    edit((c) => {
      const old = artOf(c, face);
      return old ? withArt(c, face, { ...old, ...part }) : c;
    }, gesture);
  // What it was when cropping began. An image that was chosen since stays.
  const [before] = useState(art);
  const cancel = () => {
    if (art && before) {
      const { src, ...placed } = before;
      if (Object.entries(placed).some(([key, value]) => art[key as keyof typeof placed] !== value))
        place(placed);
    }
    showProof(false);
  };
  const zoom = art?.zoom ?? 1;
  useEffect(() => {
    const element = sheet.current;
    // React's own wheel handler cannot keep the page from scrolling.
    const wheel = (event: WheelEvent) => {
      event.preventDefault();
      place(
        {
          zoom: round(clamp(zoom * Math.exp(-event.deltaY * (event.deltaMode ? 0.05 : 0.0012)), 0.1, 20), 3),
        },
        `${face} zoom`,
      );
    };
    element?.addEventListener('wheel', wheel, { passive: false });
    return () => element?.removeEventListener('wheel', wheel);
  });
  useEffect(() => sheet.current?.focus(), []);
  if (!art || !image) return null;
  const style = imageStyle(area, image, art);
  const placed = placing(area, image, art);
  const fold = foldOf(slot);
  const inset = (mm: number): React.CSSProperties => ({
    inset: `${(mm / area.height) * 100}% ${(mm / area.width) * 100}%`,
  });
  const hole = slot.startsWith('label') || slot.startsWith('disc');
  const across =
    (recordDimensions({ size: config.size, largeHole: config.records[record]?.largeHole ?? false }).hole *
      200) /
    area.width;

  // The handle that turns stands where the top of the image points to, just outside of the surface, whatever the image's size.
  const up = [-Math.sin((art.rotation * Math.PI) / 180), -Math.cos((art.rotation * Math.PI) / 180)] as const;
  const sideways = area.width / 2 / Math.max(Math.abs(up[0]), 1e-6);
  const upright = area.height / 2 / Math.max(Math.abs(up[1]), 1e-6);
  const far = area.round ? area.width / 2 : Math.min(sideways, upright);
  const foot = [
    `${round(50 + ((up[0] * far) / area.width) * 100, 3)}%`,
    `${round(50 + ((up[1] * far) / area.height) * 100, 3)}%`,
  ] as const;
  const out = (area.round ? up : sideways < upright ? [Math.sign(up[0]), 0] : [0, Math.sign(up[1])]).map(
    (v) => round(v, 4),
  ) as [number, number];
  const stem = {
    left: foot[0],
    top: foot[1],
    transform: `rotate(${round((Math.atan2(out[1], out[0]) * 180) / Math.PI, 2)}deg)`,
  };

  const drag = (event: React.PointerEvent, kind: 'move' | 'size' | 'turn') => {
    const box = sheet.current?.getBoundingClientRect();
    if (!box || event.button !== 0) return;
    event.preventDefault();
    event.stopPropagation();
    sheet.current?.focus();
    const target = event.currentTarget as HTMLElement;
    target.setPointerCapture(event.pointerId);
    const [sx, sy] = [event.clientX, event.clientY];
    const middle = [box.left + box.width * (0.5 + art.x), box.top + box.height * (0.5 - art.y)] as const;
    const reach = Math.max(Math.hypot(sx - middle[0], sy - middle[1]), 1);
    const angle = Math.atan2(sy - middle[1], sx - middle[0]);
    const move = ({ clientX, clientY, shiftKey }: PointerEvent) => {
      if (kind === 'move') {
        let [dx, dy] = [(clientX - sx) / box.width, (clientY - sy) / box.height];
        if (shiftKey) [dx, dy] = Math.abs(clientX - sx) > Math.abs(clientY - sy) ? [dx, 0] : [0, dy];
        // Near the middle it settles there.
        const settle = (v: number, size: number) => (Math.abs(v * size) < 5 ? 0 : v);
        place(
          {
            x: round(clamp(settle(art.x + dx, box.width), -2, 2), 4),
            y: round(clamp(settle(art.y - dy, box.height), -2, 2), 4),
          },
          `${face} move`,
        );
      } else if (kind === 'size') {
        place(
          {
            zoom: round(
              clamp((art.zoom * Math.hypot(clientX - middle[0], clientY - middle[1])) / reach, 0.1, 20),
              3,
            ),
          },
          `${face} size`,
        );
      } else {
        const by = ((Math.atan2(clientY - middle[1], clientX - middle[0]) - angle) * 180) / Math.PI;
        const turned = ((((art.rotation - by + 180) % 360) + 360) % 360) - 180;
        place({ rotation: shiftKey ? Math.round(turned / 15) * 15 : round(turned, 1) }, `${face} turn`);
      }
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
  const keys = (event: React.KeyboardEvent) => {
    const step = event.shiftKey ? 10 : 1;
    const by: Record<string, () => void> = {
      ArrowLeft: () => place({ x: round(clamp(art.x - step / area.width, -2, 2), 4) }),
      ArrowRight: () => place({ x: round(clamp(art.x + step / area.width, -2, 2), 4) }),
      ArrowUp: () => place({ y: round(clamp(art.y + step / area.height, -2, 2), 4) }),
      ArrowDown: () => place({ y: round(clamp(art.y - step / area.height, -2, 2), 4) }),
      '+': () => place({ zoom: round(clamp(art.zoom * 1.05, 0.1, 20), 3) }),
      '=': () => place({ zoom: round(clamp(art.zoom * 1.05, 0.1, 20), 3) }),
      '-': () => place({ zoom: round(clamp(art.zoom / 1.05, 0.1, 20), 3) }),
      ',': () => place({ rotation: art.rotation + step }),
      '.': () => place({ rotation: art.rotation - step }),
      g: () => showGuides(!guides),
      Escape: cancel,
    };
    const act = by[event.key];
    if (!act || event.ctrlKey || event.metaKey || event.altKey) return;
    event.preventDefault();
    act();
  };
  return (
    <div className="proof">
      <div className="bench">
        {/* biome-ignore lint/a11y/useSemanticElements: no element of HTML is a surface to place things on */}
        <div
          ref={sheet}
          role="group"
          // biome-ignore lint/a11y/noNoninteractiveTabindex: it is moved with the arrow keys
          tabIndex={0}
          className={area.round ? 'surface round' : 'surface'}
          aria-label={`${faceName(face, config.records.length)}, flat`}
          aria-describedby="proof-help"
          style={{ '--ratio': area.width / area.height, background: art.background } as React.CSSProperties}
          onPointerDown={(event) => drag(event, 'move')}
          onKeyDown={keys}
        >
          <img src={image.address} alt="" draggable={false} style={{ ...style, opacity: 0.28 }} />
          <span className="cut">
            <img src={image.address} alt="" draggable={false} style={style} />
          </span>
          <span className="frame" style={style}>
            {['nw', 'ne', 'sw', 'se'].map((corner) => (
              <span
                key={corner}
                className={`handle ${corner}`}
                onPointerDown={(event) => drag(event, 'size')}
              />
            ))}
          </span>
          <span className="stem" style={stem} />
          <span
            className="handle turn"
            style={{
              left: `calc(${foot[0]} + ${out[0]} * var(--stem))`,
              top: `calc(${foot[1]} + ${out[1]} * var(--stem))`,
            }}
            onPointerDown={(event) => drag(event, 'turn')}
          />
          {guides && (
            <span className="guides">
              <span className="bleed" style={inset(-BLEED)} />
              {Math.min(area.width, area.height) > 4 * SAFE && <span className="safe" style={inset(SAFE)} />}
              {fold && <span className={`fold ${fold.side}`}>{fold.name}</span>}
              {hole && <span className="hole" style={{ width: `${across}%` }} />}
            </span>
          )}
        </div>
      </div>
      <div className="proof-bar">
        <button type="button" aria-pressed={guides} onClick={() => showGuides(!guides)}>
          Guides
        </button>
        <div className="proof-words">
          {guides && (
            <p role="status">
              {covers(area, placed, art, BLEED)
                ? `The image fills the ${BLEED} mm of bleed.`
                : covers(area, placed, art, 0)
                  ? `The image ends within the ${BLEED} mm of bleed that a printer needs past the cut.`
                  : 'The image does not cover the whole surface.'}
            </p>
          )}
          <p id="proof-help" className={guides ? 'proof-help with-guides' : 'proof-help'}>
            {round(area.width, 1)} × {round(area.height, 1)} mm. Drag to move, corners to scale, the round
            handle to turn.{' '}
            <span className="keys">
              Arrow keys move by a millimetre, plus and minus scale, comma and full stop turn, G shows the
              guides, Escape cancels.
            </span>
          </p>
        </div>
        <button type="button" onClick={cancel}>
          Cancel
        </button>
        <button type="button" className="done" onClick={() => showProof(false)}>
          Done
        </button>
      </div>
    </div>
  );
}
