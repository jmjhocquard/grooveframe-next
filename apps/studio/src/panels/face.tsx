import { useEffect, useRef, useState } from 'react';
import { Choice, Colour, Group, ImageField, Scale } from '../controls.js';
import { withValue } from '../document/paths.js';
import {
  artOf,
  artPath,
  BLANK,
  type FaceId,
  faceName,
  faceOf,
  facesOf,
  isOwn,
  withArt,
  withArtFor,
} from '../document/selection.js';
import { useHeld } from '../flat.js';
import { addressOf, edit, say, select, showProof, useConfig, useStudio } from '../store.js';

/** One printed surface: its image first, then what the surface is made of. */
export function FacePanel({ face }: { face: FaceId }) {
  const config = useConfig();
  const proof = useStudio((state) => state.proof);
  const { slot, record } = faceOf(face);
  const art = artOf(config, face);
  const held = useHeld(art?.src);
  const path = artPath(config, face);
  const own = isOwn(config, face);
  const several = config.records.length > 1;
  const others = facesOf(config).filter((each) => each !== face);
  const copyTo = (to: FaceId, swap: boolean) =>
    edit((c) => {
      const [here, there] = [artOf(c, face), artOf(c, to)];
      const copied = withArtFor(c, to, here);
      return swap ? withArtFor(copied, face, there) : copied;
    });
  const [elsewhere, setElsewhere] = useState<FaceId>();
  const target = others.find((each) => each === elsewhere) ?? others[0];
  // Leaving the crop view leads back to where it was opened.
  const crop = useRef<HTMLButtonElement>(null);
  const cropped = useRef(false);
  useEffect(() => {
    if (cropped.current && !proof && document.activeElement === document.body) crop.current?.focus();
    cropped.current = proof;
  }, [proof]);
  /** Gives this record artwork of its own, starting from what it shows, or lets it follow the others again. */
  const setOwn = (on: boolean) =>
    edit((c) =>
      on === isOwn(c, face)
        ? c
        : withValue(c, `records.${record}.artwork.${slot}`, on ? (artOf(c, face) ?? BLANK) : null),
    );
  const placing = art?.src && (
    <>
      <Choice path={`${path}.fit`} label="Fit" names={{ cover: 'Fill', contain: 'Whole', fill: 'Stretch' }} />
      <Scale path={`${path}.zoom`} label="Size" factor={100} unit="%" from={20} to={500} ratio />
      <Scale path={`${path}.x`} label="Shift right" factor={100} unit="%" step={0.1} from={-100} to={100} />
      <Scale path={`${path}.y`} label="Shift up" factor={100} unit="%" step={0.1} from={-100} to={100} />
      <Scale path={`${path}.rotation`} label="Turn" unit="°" step={0.1} from={-180} to={180} />
      <Colour path={`${path}.background`} label="Background" />
    </>
  );
  const image = (
    <>
      {record !== undefined && (several || own) && (
        <fieldset className="choice">
          <legend>Shown on</legend>
          <div style={{ '--columns': 2 } as React.CSSProperties}>
            {[false, true].map((alone) => (
              <label key={String(alone)}>
                <input type="radio" name="shown-on" checked={own === alone} onChange={() => setOwn(alone)} />
                <span>{alone ? 'This one only' : 'Every record'}</span>
              </label>
            ))}
          </div>
        </fieldset>
      )}
      <ImageField
        path={path}
        label="Image"
        address={addressOf(art?.src)}
        onClear={() => edit((c) => withArt(c, face, isOwn(c, face) ? BLANK : null))}
      />
    </>
  );
  return (
    <>
      <Group title={proof ? 'Placing' : 'Artwork'}>
        {/* While cropping, the numbers are what goes with the picture on the stage. */}
        {!proof && image}
        {art?.src && !proof && (
          <button type="button" ref={crop} className="wide" disabled={!held} onClick={() => showProof(true)}>
            Crop on the stage
          </button>
        )}
        {placing}
      </Group>
      {proof && <Group title="Image">{image}</Group>}
      {art?.src && others.length > 0 && (
        <Group title="Use elsewhere">
          <div className="row">
            <span className="mark" />
            <label htmlFor="elsewhere">Surface</label>
            <select
              id="elsewhere"
              value={target}
              onChange={(event) => setElsewhere(event.target.value as FaceId)}
            >
              {others.map((each) => (
                <option key={each} value={each}>
                  {faceName(each, config.records.length)}
                </option>
              ))}
            </select>
          </div>
          <div className="actions">
            {[false, true].map((swap) => (
              <button
                key={String(swap)}
                type="button"
                onClick={() => {
                  if (!target) return;
                  copyTo(target, swap);
                  const name = faceName(target, config.records.length);
                  say(swap ? `Swapped with: ${name}.` : `Copied to: ${name}.`);
                }}
              >
                {swap ? 'Swap with it' : 'Copy to it'}
              </button>
            ))}
          </div>
        </Group>
      )}
      <p className="links">
        {slot.startsWith('inner') ? (
          <button type="button" className="plain" onClick={() => select('inner')}>
            Paper of the inner sleeve
          </button>
        ) : /^(label|disc)/.test(slot) ? (
          <button type="button" className="plain" onClick={() => select(`record:${record ?? 0}`)}>
            Vinyl and label paper
          </button>
        ) : (
          <button type="button" className="plain" onClick={() => select('sleeve')}>
            Board and finish
          </button>
        )}
      </p>
    </>
  );
}
