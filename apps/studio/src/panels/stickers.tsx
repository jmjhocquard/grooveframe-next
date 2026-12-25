import { useEffect, useRef, useState } from 'react';
import { Choice, Colour, Group, ImageField, Scale, Words } from '../controls.js';
import { moved, without } from '../document/paths.js';
import { freePlace, newSticker } from '../document/start.js';
import { addressOf, editValue, say, select, useConfig } from '../store.js';

const MOST = 12;

/** All stickers, from the first one stuck on to the last, which lies on top. */
export function StickersPanel() {
  const { stickers, film, packaging } = useConfig();
  const list = useRef<HTMLOListElement>(null);
  const [step, setStep] = useState<{ to: number; by: number }>();
  const move = (from: number, by: number) => {
    editValue('stickers', moved(stickers, from, from + by));
    setStep({ to: from + by, by });
    say(`${stickers[from]?.name} is now ${from + by + 1} of ${stickers.length}.`);
  };
  // The focus goes along with the sticker, so that a second press moves the same one.
  useEffect(() => {
    if (!step) return;
    const buttons = list.current?.children[step.to]?.querySelectorAll<HTMLButtonElement>('.icon');
    const [earlier, later] = buttons ?? [];
    const same = step.by < 0 ? earlier : later;
    (same?.disabled ? (step.by < 0 ? later : earlier) : same)?.focus();
  }, [step]);
  return (
    <Group title="In the order they were stuck on">
      {stickers.length > 0 && (
        <ol className="stickers" ref={list}>
          {stickers.map((sticker, i) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: the order is what identifies a sticker
            <li key={i}>
              <button type="button" className="entry" onClick={() => select(`sticker:${i}`)}>
                <span className={`chip ${sticker.shape}`} style={{ background: sticker.color }} />
                <span>
                  {sticker.name}
                  <small>
                    {sticker.surface === 'front' ? 'Front' : 'Back'}, on the{' '}
                    {sticker.on === 'film' && film.enabled ? 'shrink-wrap' : 'board'}
                  </small>
                </span>
              </button>
              <button
                type="button"
                className="icon"
                aria-label={`Move ${sticker.name} earlier`}
                disabled={i === 0}
                onClick={() => move(i, -1)}
              >
                ↑
              </button>
              <button
                type="button"
                className="icon"
                aria-label={`Move ${sticker.name} later`}
                disabled={i === stickers.length - 1}
                onClick={() => move(i, 1)}
              >
                ↓
              </button>
            </li>
          ))}
        </ol>
      )}
      <button
        type="button"
        className="wide"
        disabled={stickers.length >= MOST}
        onClick={() => {
          const added = newSticker(stickers.length, film.enabled);
          editValue('stickers', [...stickers, { ...added, ...freePlace(stickers, added, 55) }]);
          select(`sticker:${stickers.length}`);
        }}
      >
        Add a sticker
      </button>
      {packaging.type === 'none' && <p className="hint">Without a package, stickers lie on the record.</p>}
      {stickers.length >= MOST && <p className="hint">Twelve stickers are the most a package can carry.</p>}
    </Group>
  );
}

export function StickerPanel({ index }: { index: number }) {
  const { stickers, film } = useConfig();
  const sticker = stickers[index];
  if (!sticker) return null;
  const path = `stickers.${index}`;
  const { shape } = sticker;
  return (
    <>
      <Group title="Print">
        <Words path={`${path}.name`} label="Name" />
        <ImageField
          path={`${path}.src`}
          label="Image"
          address={addressOf(sticker.src)}
          onClear={() => editValue(`${path}.src`, '')}
        />
        {!sticker.src && <Words path={`${path}.text`} label="Text" lines={3} />}
        {!sticker.src && <Colour path={`${path}.textColor`} label="Ink" />}
        <Colour path={`${path}.color`} label="Colour" />
      </Group>
      <Group title="Place">
        <p className="hint">
          Drag the sticker on the product and turn it by its round handle, or type its place. On the product,
          arrow keys move it by a millimetre, with Shift by ten; comma and full stop turn it.
        </p>
        <Choice path={`${path}.surface`} label="Side" />
        {film.enabled && (
          <Choice path={`${path}.on`} label="Stuck on" names={{ film: 'Shrink-wrap', board: 'Sleeve' }} />
        )}
        <Scale path={`${path}.x`} label="Shift right" unit="mm" step={0.1} from={-160} to={160} />
        <Scale path={`${path}.y`} label="Shift up" unit="mm" step={0.1} from={-160} to={160} />
        <Scale path={`${path}.rotation`} label="Turn" unit="°" step={0.1} from={-180} to={180} />
      </Group>
      <Group title="Form">
        <Choice path={`${path}.shape`} label="Outline" names={{ 'die-cut': 'Die-cut' }} />
        <Scale
          path={`${path}.width`}
          label={shape === 'circle' ? 'Diameter' : 'Width'}
          unit="mm"
          step={0.5}
          to={200}
        />
        {shape !== 'circle' && <Scale path={`${path}.height`} label="Height" unit="mm" step={0.5} to={200} />}
        {shape === 'rectangle' && (
          <Scale path={`${path}.radius`} label="Corners" unit="mm" step={0.5} to={40} />
        )}
        {shape === 'die-cut' && <Scale path={`${path}.border`} label="Border" unit="mm" step={0.1} />}
        {shape === 'die-cut' && !sticker.src && (
          <p className="hint">The outline follows an image with transparent parts.</p>
        )}
      </Group>
      <Group title="Material">
        <Choice path={`${path}.material`} label="Kind" columns={3} />
        <Scale path={`${path}.thickness`} label="Thickness" unit="mm" step={0.01} to={0.5} />
        <Scale path={`${path}.lift`} label="Loose edge" factor={100} unit="%" />
      </Group>
      <div className="actions">
        <button
          type="button"
          disabled={stickers.length >= MOST}
          onClick={() => {
            editValue('stickers', [
              ...stickers,
              {
                ...sticker,
                name: `${sticker.name}, copy`.slice(0, 80),
                ...freePlace(stickers, sticker, 12),
              },
            ]);
            select(`sticker:${stickers.length}`);
          }}
        >
          Duplicate
        </button>
        <button
          type="button"
          onClick={() => {
            editValue('stickers', without(stickers, index));
            select('stickers');
          }}
        >
          Remove
        </button>
      </div>
    </>
  );
}
