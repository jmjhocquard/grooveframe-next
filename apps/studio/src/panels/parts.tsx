/** Settings of the package, the inner sleeves, the records and the film. */
import { parseConfig } from '@grooveframe/core';
import { useId } from 'react';
import { Choice, Colour, Group, ImageField, Scale, Switch, Toggle } from '../controls.js';
import { moved, without } from '../document/paths.js';
import { faceId, faceName, withRecords } from '../document/selection.js';
import { addressOf, edit, editValue, select, showOpen, useConfig, useStudio } from '../store.js';
import { Disc } from '../thumbs.js';

const [NEW_RECORD] = parseConfig({ records: [{}] }).config.records;
const [NEW_COLOUR] = NEW_RECORD?.colors ?? [];

export function SleevePanel() {
  const config = useConfig();
  const { packaging } = config;
  const opened = useStudio((state) => state.opened);
  const openId = useId();
  const board = packaging.type !== 'none';
  const mask = (key: 'spotGloss' | 'foil' | 'emboss', label: string) => (
    <ImageField
      path={`packaging.${key}`}
      label={label}
      address={addressOf(packaging[key])}
      onClear={() => editValue(`packaging.${key}`, '')}
    />
  );
  return (
    <>
      <Group title="Format" quiet>
        <Choice
          heading
          path="packaging.type"
          label="Type"
          names={{ sleeve: 'Sleeve', gatefold: 'Gatefold', box: 'Box', none: 'None' }}
          onPick={(type) => {
            editValue('packaging.type', type);
            // Closed, a gatefold looks like a sleeve, and nobody would see what has changed.
            showOpen(type === 'gatefold');
          }}
        />
        {(packaging.type === 'gatefold' || packaging.type === 'box') && (
          <div className="row">
            <span className="mark" />
            <label htmlFor={openId}>Show it open</label>
            <Switch id={openId} on={opened} onChange={showOpen} />
          </div>
        )}
        <Choice path="size" label="Size" names={{ 7: '7 inch', 10: '10 inch', 12: '12 inch' }} />
      </Group>
      {board && (
        <>
          <Group title="Finish" quiet>
            <Choice heading path="packaging.finish" label="Finish" columns={3} />
          </Group>
          <Group title="Board">
            <Scale path="packaging.spine" label="Spine" unit="mm" step={0.1} auto="Auto" to={40} />
            <Scale path="packaging.boardThickness" label="Thickness" unit="mm" step={0.05} />
            <Scale path="packaging.wear" label="Handling" factor={100} unit="%" />
            <Colour path="packaging.printColor" label="Print" />
            <Colour path="packaging.boardColor" label="Raw board" />
          </Group>
          <Group title="On the front">
            <p className="hint">Light areas of each image carry the effect.</p>
            {mask('spotGloss', 'Spot varnish')}
            {mask('foil', 'Foil')}
            {packaging.foil && <Colour path="packaging.foilColor" label="Foil colour" />}
            {mask('emboss', 'Embossing')}
            {packaging.emboss && <Scale path="packaging.embossDepth" label="Height" unit="mm" step={0.05} />}
          </Group>
        </>
      )}
      <Group title="Chance">
        <Scale path="seed" label="Variation" unit="" from={0} to={200} />
        <p className="hint">Folds, wear, splatter and tracks all follow from this number.</p>
      </Group>
    </>
  );
}

export function InnerPanel() {
  const { inner } = useConfig();
  return (
    <>
      <Group title="Paper" quiet>
        <Choice
          heading
          path="inner.type"
          label="Type"
          names={{ none: 'None', plain: 'Closed', 'die-cut': 'With a hole' }}
        />
        {inner.type !== 'none' && <Colour path="inner.color" label="Colour" />}
      </Group>
      {inner.type !== 'none' && (
        <p className="links">
          <button type="button" className="plain" onClick={() => select('face:innerFront')}>
            Artwork on the front
          </button>
          <button type="button" className="plain" onClick={() => select('face:innerBack')}>
            Artwork on the back
          </button>
        </p>
      )}
    </>
  );
}

const COLOUR_NAMES = ['Base', 'Second', 'Third', 'Fourth'];

export function RecordPanel({ index }: { index: number }) {
  const config = useConfig();
  const { records, size } = config;
  const record = records[index];
  if (!record) return null;
  const path = `records.${index}`;
  const places = records.map((_, i) => i);
  const several = record.pattern !== 'solid' && record.pattern !== 'picture';
  const colours = several ? record.colors : record.colors.slice(0, 1);
  return (
    <>
      <Group title="Pressing" quiet>
        <Choice
          heading
          path={`${path}.pattern`}
          label="Pattern"
          columns={4}
          picture={(pattern) => (
            <Disc config={config} record={record} index={index} pattern={pattern as typeof record.pattern} />
          )}
          onPick={(pattern) =>
            edit((c) => ({
              ...c,
              records: c.records.map((each, i) =>
                i === index
                  ? {
                      ...each,
                      pattern: pattern as typeof each.pattern,
                      // Most patterns are invisible in a single colour.
                      colors:
                        each.colors.length < 2 && !['solid', 'picture'].includes(String(pattern))
                          ? [...each.colors, { color: '#e8e4da', opacity: 1 }]
                          : each.colors,
                    }
                  : each,
              ),
            }))
          }
        />
        {record.pattern === 'picture' && (
          <p className="links">
            <button type="button" className="plain" onClick={() => select(`face:${faceId('discA', index)}`)}>
              {faceName(faceId('discA', index), records.length)}
            </button>
            <button type="button" className="plain" onClick={() => select(`face:${faceId('discB', index)}`)}>
              {faceName(faceId('discB', index), records.length)}
            </button>
          </p>
        )}
        {several && (
          <>
            <Scale path={`${path}.scale`} label="Size" factor={100} unit="%" from={30} to={300} ratio />
            <Scale path={`${path}.amount`} label="Amount" factor={100} unit="%" />
          </>
        )}
      </Group>
      <Group title={colours.length > 1 ? 'Colours' : 'Colour'}>
        {colours.map(({ opacity }, i) => {
          const name = colours.length > 1 ? (COLOUR_NAMES[i] as string) : 'Vinyl';
          return (
            // biome-ignore lint/suspicious/noArrayIndexKey: a colour has no other identity than its place
            <div key={i} className="pressed">
              <Colour path={`${path}.colors.${i}.color`} label={name} fill={opacity}>
                {i > 0 && (
                  <button
                    type="button"
                    className="icon"
                    aria-label={`Remove the ${name.toLowerCase()} colour`}
                    onClick={() => editValue(`${path}.colors`, without(record.colors, i))}
                  >
                    ×
                  </button>
                )}
              </Colour>
              <Scale path={`${path}.colors.${i}.opacity`} label="Pigment" factor={100} unit="%" />
            </div>
          );
        })}
        {several && record.colors.length < 4 && (
          <button
            type="button"
            className="wide"
            onClick={() =>
              editValue(`${path}.colors`, [...record.colors, { ...NEW_COLOUR, color: '#c8c4ba' }])
            }
          >
            Add a colour
          </button>
        )}
      </Group>
      <Group title="Body">
        <Choice path={`${path}.weight`} label="Weight" names={{ standard: 'Standard', heavy: '180 g' }} />
        <Scale path={`${path}.tracks`} label="Tracks" auto="Auto" />
        {size === 7 && <Toggle path={`${path}.largeHole`} label="Large hole" />}
        <Colour path={`${path}.labelColor`} label="Label paper" />
        <p className="links">
          <button type="button" className="plain" onClick={() => select(`face:${faceId('labelA', index)}`)}>
            {faceName(faceId('labelA', index), records.length)}
          </button>
          <button type="button" className="plain" onClick={() => select(`face:${faceId('labelB', index)}`)}>
            {faceName(faceId('labelB', index), records.length)}
          </button>
        </p>
      </Group>
      <Group title="Records in this package">
        <div className="actions">
          <button
            type="button"
            disabled={records.length >= 4}
            onClick={() => {
              edit((c) => withRecords(c, [...places, index]));
              select(`record:${records.length}`);
            }}
          >
            Add a copy
          </button>
          <button
            type="button"
            disabled={index === 0}
            onClick={() => {
              edit((c) => withRecords(c, moved(places, index, index - 1)));
              select(`record:${index - 1}`);
            }}
          >
            Move forward
          </button>
          <button
            type="button"
            disabled={records.length < 2}
            onClick={() => edit((c) => withRecords(c, without(places, index)))}
          >
            Remove
          </button>
        </div>
      </Group>
    </>
  );
}

export function FilmPanel() {
  const { film, packaging } = useConfig();
  if (packaging.type === 'none')
    return <p className="hint">Shrink-wrap needs a package to go around. Choose one under Package.</p>;
  return (
    <Group title="Seal">
      <Toggle path="film.enabled" label="Shrink-wrapped" />
      {film.enabled && (
        <>
          <Scale path="film.tension" label="Tension" factor={100} unit="%" />
          <Scale path="film.gloss" label="Gloss" factor={100} unit="%" />
          <Scale path="film.opened" label="Cut open" factor={100} unit="%" />
          <p className="hint">The record can come out once the wrap is cut open by about a third.</p>
        </>
      )}
    </Group>
  );
}
