/** The package laid flat: the way to every setting. A list of buttons that happens to look like the package. */
import type { ArtworkSlot } from '@grooveframe/core';
import { Fragment, type ReactNode, useEffect, useRef, useState } from 'react';
import {
  FACE_NAMES,
  type FaceId,
  faceName,
  faceOf,
  facesOf,
  nameOf,
  type Selection,
} from './document/selection.js';
import { areaOf, Flat } from './flat.js';
import { edit, select, useConfig, useStudio } from './store.js';
import { Disc } from './thumbs.js';

function Item({
  to,
  name,
  className = '',
  style,
  brief = false,
  label,
  children,
}: {
  to: Selection;
  name: string;
  /** Only the picture is seen, and its name when the pointer rests on it. */
  brief?: boolean;
  /** What is seen instead of the name. */
  label?: ReactNode;
  className?: string;
  style?: React.CSSProperties;
  children?: ReactNode;
}) {
  // A single sticker has no place of its own here: it belongs to the stickers.
  const on = useStudio(
    ({ selected }) => selected === to || (to === 'stickers' && selected.startsWith('sticker:')),
  );
  const [over, setOver] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  // On a phone the map is a strip, and what was clicked on the product may lie outside of it.
  // A page that has just been opened stays at its top.
  const before = useRef(on);
  useEffect(() => {
    if (on && !before.current) button.current?.scrollIntoView({ block: 'nearest', inline: 'center' });
    before.current = on;
  }, [on]);
  return (
    <li
      className={over ? `${className} over` : className}
      style={style}
      // The window takes what is dropped, and asks here where it belongs.
      {...(to.startsWith('face:') && {
        'data-face': to.slice(5),
        onDragOver: () => setOver(true),
        onDragLeave: () => setOver(false),
        onDrop: () => setOver(false),
      })}
    >
      <button
        ref={button}
        type="button"
        aria-current={on ? 'true' : undefined}
        aria-label={name}
        title={brief ? name : undefined}
        onClick={() => select(to)}
      >
        {children}
        {!brief && <span className="name">{label ?? name}</span>}
      </button>
    </li>
  );
}

const SHORT: Partial<Record<ArtworkSlot, string>> = {
  innerFront: 'Inner front',
  innerBack: 'Inner back',
  discA: 'Disc A',
  discB: 'Disc B',
};

export function PackageMap() {
  const config = useConfig();
  const { packaging, inner, records, film, stickers } = config;
  // Light, view, movement and files belong to the whole scene. The parts stay at hand, but their settings need the room.
  const brief = useStudio(({ selected }) => ['light', 'view', 'motion', 'export'].includes(selected));
  const faces = facesOf(config);
  const several = records.length > 1;
  const blankOf = (slot: ArtworkSlot, record = 0) =>
    slot.startsWith('inner')
      ? inner.color
      : slot.startsWith('label')
        ? (records[record]?.labelColor ?? '#e8dcc0')
        : packaging.printColor;
  const face = (id: FaceId, className = 'face') => {
    const { slot, record } = faceOf(id);
    const { width, height } = areaOf(config, slot);
    const short = SHORT[slot];
    const name = several
      ? faceName(id, records.length)
          .replace(/^Inner sleeve (\d), /, 'Inner\u00a0$1 ')
          .replace(', side', '')
      : (short ?? FACE_NAMES[slot]);
    return (
      <Item
        key={id}
        to={`face:${id}`}
        name={name}
        className={className}
        brief={brief}
        style={{ '--w': width, '--h': height } as React.CSSProperties}
      >
        <Flat config={config} face={id} blank={blankOf(slot, record)} stretch={slot === 'spine'} inviting />
      </Item>
    );
  };
  const cover = faces.filter((slot) => ['back', 'spine', 'front'].includes(slot));
  const inside = faces.filter((slot) => slot.startsWith('inside'));
  const kept = (Object.keys(FACE_NAMES) as ArtworkSlot[]).filter(
    (slot) => config.artwork[slot] && !faces.some((id) => faceOf(id).slot === slot),
  );
  return (
    <nav
      className={['map', inside.length && 'wide', brief && 'brief'].filter(Boolean).join(' ')}
      aria-label="Parts of the package"
    >
      <div className="parts">
        {cover.length > 0 && (
          <ul className="sheet">
            {[...cover, ...inside].map((slot) => face(slot, slot === 'spine' ? 'face spine' : 'face'))}
          </ul>
        )}
        <ul className="discs">
          {/* Each record is followed by what belongs to it. */}
          {records.map((record, i) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: a record has no other identity than its place
            <Fragment key={i}>
              <Item to={`record:${i}`} name={nameOf(`record:${i}`, config)} className="round" brief={brief}>
                <Disc config={config} record={record} index={i} />
              </Item>
              {faces
                .filter((id) => faceOf(id).record === i)
                .map((id) => face(id, id.startsWith('inner') ? 'small' : 'small round'))}
            </Fragment>
          ))}
        </ul>
      </div>
      <ul className="words">
        <Item to="sleeve" name="Package" />
        <Item to="inner" name="Inner" />
        <Item
          to="film"
          name={film.enabled ? 'Shrink-wrap, on' : 'Shrink-wrap, off'}
          label={
            <>
              Shrink-wrap
              <svg className="lit" viewBox="0 0 12 12" aria-hidden="true">
                <circle cx="6" cy="6" r="5" />
                {film.enabled && <path d="m3.4 6.2 1.8 1.8 3.5-3.8" />}
              </svg>
            </>
          }
        />
        <Item
          to="stickers"
          name={stickers.length ? `Stickers, ${stickers.length}` : 'Stickers'}
          label={
            <>
              Stickers
              {/* A picture of the number, which the name of the button says in words. */}
              {stickers.length > 0 && <b data-count={stickers.length} />}
            </>
          }
        />
      </ul>
      {kept.length > 0 && (
        <p className="kept">
          Kept, but not part of this package:{' '}
          {kept.map((slot) => (
            <button key={slot} type="button" className="plain" onClick={() => select(`face:${slot}`)}>
              {FACE_NAMES[slot]}
            </button>
          ))}
          <button
            type="button"
            className="plain"
            onClick={() =>
              edit((c) => ({
                ...c,
                artwork: { ...c.artwork, ...Object.fromEntries(kept.map((slot) => [slot, null])) },
              }))
            }
          >
            Remove {kept.length > 1 ? 'all' : 'it'}
          </button>
        </p>
      )}
    </nav>
  );
}
