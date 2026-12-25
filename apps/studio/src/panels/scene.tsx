/** Light, background and point of view. */
import { parseConfig, type SoftboxConfig } from '@grooveframe/core';
import { Choice, Colour, Group, Scale, Toggle } from '../controls.js';
import { without } from '../document/paths.js';
import { restingPose } from '../stage.js';
import { edit, editValue, useConfig } from '../store.js';

const NEW_BOX = parseConfig({ lighting: { preset: 'custom', softboxes: [{}] } }).config.lighting
  .softboxes[0] as SoftboxConfig;

/** The pictures of the guide, which `tools/preset-pictures.ts` draws with the engine. */
const PICTURES = import.meta.glob<string>(
  '../../../site/pictures/guide/{studio,window,overhead,rim,gallery,front,three-quarter,rear,spine,groove-macro,open-gatefold,partly-out,record-out,floating,exploded}.webp',
  { eager: true, query: '?url', import: 'default' },
);
const picture = (name: string) => {
  const address = PICTURES[`../../../site/pictures/guide/${name}.webp`];
  return address ? (
    <img className="sample" src={address} alt="" width="160" height="160" draggable={false} />
  ) : (
    <span className="sample own" />
  );
};

export function LightPanel() {
  const { lighting, background } = useConfig();
  return (
    <>
      <Group title="Lamps" quiet>
        <Choice
          heading
          path="lighting.preset"
          label="Lamps"
          columns={3}
          names={{ custom: 'My own' }}
          picture={picture}
        />
        <Scale path="lighting.exposure" label="Exposure" unit="stops" step={0.1} from={-2} to={2} />
        <Scale path="lighting.rotation" label="Turn lights" unit="°" />
        <Scale path="lighting.reflections" label="Reflections" factor={100} unit="%" />
        <Scale path="lighting.room" label="Room" factor={100} unit="%" from={0} to={300} />
      </Group>
      {lighting.preset === 'custom' && (
        <>
          {lighting.softboxes.map((_, i) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: a lamp has no other identity than its place
            <Group key={i} title={`Softbox ${i + 1}`}>
              <Scale
                path={`lighting.softboxes.${i}.position.x`}
                label="Shift right"
                unit="mm"
                step={10}
                from={-2000}
                to={2000}
              />
              <Scale
                path={`lighting.softboxes.${i}.position.y`}
                label="Shift up"
                unit="mm"
                step={10}
                from={-2000}
                to={2000}
              />
              <Scale
                path={`lighting.softboxes.${i}.position.z`}
                label="In front"
                unit="mm"
                step={10}
                from={-2000}
                to={2000}
              />
              <Scale path={`lighting.softboxes.${i}.width`} label="Width" unit="mm" step={10} to={2000} />
              <Scale path={`lighting.softboxes.${i}.height`} label="Height" unit="mm" step={10} to={2000} />
              <Scale path={`lighting.softboxes.${i}.roll`} label="Turn" unit="°" />
              <Scale
                path={`lighting.softboxes.${i}.intensity`}
                label="Brightness"
                factor={100}
                unit="%"
                from={0}
                to={500}
              />
              <Scale path={`lighting.softboxes.${i}.falloff`} label="Darker rim" factor={100} unit="%" />
              <Scale path={`lighting.softboxes.${i}.feather`} label="Soft edge" factor={100} unit="%" />
              <Colour path={`lighting.softboxes.${i}.color`} label="Colour" />
              <div className="actions">
                <button
                  type="button"
                  onClick={() => editValue('lighting.softboxes', without(lighting.softboxes, i))}
                >
                  Remove softbox {i + 1}
                </button>
              </div>
            </Group>
          ))}
          <button
            type="button"
            className="wide"
            disabled={lighting.softboxes.length >= 8}
            onClick={() => editValue('lighting.softboxes', [...lighting.softboxes, NEW_BOX])}
          >
            Add a softbox
          </button>
        </>
      )}
      <Group title="Background">
        <Toggle path="background.transparent" label="Transparent" />
        {!background.transparent && <Colour path="background.color" label="Backdrop" />}
        <Choice
          path="background.ground"
          label="Shadow falls on"
          names={{ none: 'Nothing', floor: 'Floor', wall: 'Wall' }}
        />
        {background.ground !== 'none' && (
          <Scale path="background.shadow" label="Shadow" factor={100} unit="%" />
        )}
      </Group>
    </>
  );
}

const VIEWS = {
  'three-quarter': 'Three-quarter',
  'groove-macro': 'Grooves',
  'open-gatefold': 'Gatefold open',
  'partly-out': 'Record half out',
  'record-out': 'Record out',
};

export function ViewPanel() {
  const config = useConfig();
  const rest = restingPose(config);
  const { type } = config.packaging;
  return (
    <>
      <Group title="Camera" quiet>
        <Choice
          heading
          path="camera.preset"
          label="Point of view"
          columns={4}
          names={VIEWS}
          picture={picture}
          without={(preset) =>
            preset === 'open-gatefold' && type !== 'gatefold'
              ? 'Needs a gatefold'
              : type === 'none' && ['spine', 'partly-out', 'record-out'].includes(String(preset))
                ? 'Needs a package'
                : undefined
          }
          onPick={(preset) =>
            // A new point of view starts without what was changed on the last one.
            edit((c) => ({
              ...c,
              camera: { ...c.camera, preset: preset as typeof c.camera.preset },
              pose: Object.fromEntries(Object.keys(c.pose).map((key) => [key, null])) as typeof c.pose,
            }))
          }
        />
        <Scale path="camera.fov" label="Lens" unit="°" from={8} to={60} />
      </Group>
      <Group title="Turn and shift">
        <Scale path="pose.yaw" label="Turn" unit="°" fallback={rest.yaw} from={-180} to={180} />
        <Scale path="pose.pitch" label="Tilt" unit="°" fallback={rest.pitch} />
        <Scale
          path="pose.zoom"
          label="Zoom"
          factor={100}
          unit="%"
          fallback={rest.zoom}
          from={40}
          to={1200}
          ratio
        />
        <Scale path="pose.panX" label="Shift right" unit="mm" fallback={rest.panX} from={-200} to={200} />
        <Scale path="pose.panY" label="Shift up" unit="mm" fallback={rest.panY} from={-200} to={200} />
      </Group>
      <Group title="Open and out">
        {type !== 'none' && (
          <Scale path="pose.record" label="Record out" factor={100} unit="%" fallback={rest.record} />
        )}
        {config.inner.type !== 'none' && type !== 'none' && (
          <Scale path="pose.inner" label="Inner sleeve" factor={100} unit="%" fallback={rest.inner} />
        )}
        {config.records.length > 1 && (
          <div className="row" title="Which record comes out of the package">
            <span className="mark" />
            <label htmlFor="which-out">Comes out</label>
            <select
              id="which-out"
              value={config.pose.only ?? ''}
              onChange={(event) =>
                editValue('pose.only', event.target.value ? Number(event.target.value) : null)
              }
            >
              <option value="">Every record</option>
              {config.records.map((_, i) => (
                // biome-ignore lint/suspicious/noArrayIndexKey: a record has no other identity than its place
                <option key={i} value={i}>
                  Record {i + 1}
                </option>
              ))}
            </select>
          </div>
        )}
        {(type === 'gatefold' || type === 'box') && (
          <Scale
            path="pose.open"
            label={type === 'box' ? 'Lid' : 'Gatefold'}
            factor={100}
            unit="%"
            fallback={rest.open}
          />
        )}
        <Scale path="pose.explode" label="Exploded" factor={100} unit="%" fallback={rest.explode} />
        <Scale path="pose.spin" label="Record turn" unit="°" fallback={rest.spin} from={-180} to={180} />
      </Group>
    </>
  );
}
