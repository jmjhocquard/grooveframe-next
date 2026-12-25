/** Movements: ready-made ones, and the values of the clip chosen on the timeline. */
import {
  ANIMATION_NAMES,
  type AnimationName,
  animationFits,
  animationLabel,
  type ClipConfig,
  createAnimation,
  type GrooveframeConfig,
  type GrooveframeInput,
} from '@grooveframe/core';
import { useMemo, useState } from 'react';
import { Choice, Group, Scale, Switch, Toggle } from '../controls.js';
import { without } from '../document/paths.js';
import { playFromStart } from '../stage.js';
import { edit, editValue, useConfig } from '../store.js';
import { firstMove, TARGETS, useClip } from '../timeline.js';

const EASES = { linear: 'Even', smooth: 'Smooth', in: 'Starts slowly', out: 'Ends slowly', spring: 'Spring' };

const made = (name: AnimationName, config: GrooveframeConfig, reverse: boolean) =>
  createAnimation(name, { ...config, animation: { duration: 0, clips: [] } } as GrooveframeInput, {
    direction: reverse ? 'reverse' : 'forward',
  });

/** Why a movement would show nothing on this package. */
function reasonAgainst(name: AnimationName, config: GrooveframeConfig): string | undefined {
  if (animationFits(name, config)) return undefined;
  if (animationFits(name, { ...config, film: { ...config.film, enabled: false } }))
    return 'Needs the wrap cut open';
  return name === 'open-close' ? 'Needs a gatefold or a box' : 'Needs a package';
}

export function MotionPanel() {
  const config = useConfig();
  const { animation } = config;
  const [reverse, setReverse] = useState(false);
  const [chosen, choose] = useClip();
  const clip = chosen === undefined ? undefined : animation.clips[chosen];
  // The one in use is marked for as long as it is as it was made.
  const used = useMemo(() => {
    const now = JSON.stringify(config.animation);
    return ANIMATION_NAMES.find((name) => JSON.stringify(made(name, config, reverse)) === now);
  }, [config, reverse]);
  const apply = (name: AnimationName) => {
    edit((c) => ({ ...c, animation: made(name, c, reverse) }));
    choose(undefined);
    playFromStart();
  };
  return (
    <>
      {clip && chosen !== undefined && (
        <Group title={`Clip: ${TARGETS[clip.target].name.toLowerCase()}`}>
          <Choice
            path={`animation.clips.${chosen}.target`}
            label="Moves"
            columns={2}
            names={Object.fromEntries(Object.entries(TARGETS).map(([key, { name }]) => [key, name]))}
            onPick={(target) =>
              // Degrees make no sense as millimetres, so the clip starts afresh.
              editValue(`animation.clips.${chosen}`, {
                ...clip,
                target,
                ...firstMove(config, target as ClipConfig['target']),
              })
            }
          />
          <Scale
            path={`animation.clips.${chosen}.start`}
            label="Starts at"
            unit="s"
            step={0.05}
            to={Math.max(animation.duration, 1)}
          />
          <Scale
            path={`animation.clips.${chosen}.duration`}
            label="Lasts"
            unit="s"
            step={0.05}
            to={Math.max(animation.duration, 1)}
          />
          <ClipValue index={chosen} clip={clip} end="from" label="From" />
          <ClipValue index={chosen} clip={clip} end="to" label="To" />
          <Choice path={`animation.clips.${chosen}.ease`} label="Shape" columns={2} names={EASES} />
          <div className="actions">
            <button
              type="button"
              onClick={() => {
                editValue('animation.clips', without(animation.clips, chosen));
                choose(undefined);
              }}
            >
              Remove clip
            </button>
          </div>
        </Group>
      )}
      <Group title="Ready-made">
        <div className="row">
          <span className="mark" />
          <label htmlFor="reverse">Backwards</label>
          <Switch id="reverse" on={reverse} onChange={setReverse} />
        </div>
        <div className="moves">
          {ANIMATION_NAMES.map((name) => {
            const reason = reasonAgainst(name, config);
            return (
              <button
                key={name}
                type="button"
                disabled={Boolean(reason)}
                aria-pressed={used === name}
                onClick={() => apply(name)}
              >
                {animationLabel(name)}
                {reason && <small>{reason}</small>}
              </button>
            );
          })}
        </div>
      </Group>
      <Group title="Whole movement">
        <Scale path="animation.duration" label="Length" unit="s" step={0.1} to={30} />
        <Toggle path="animation.loop" label="Start again at the end" />
        {animation.duration > 0 && (
          <div className="actions">
            <button
              type="button"
              onClick={() => edit((c) => ({ ...c, animation: { ...c.animation, duration: 0, clips: [] } }))}
            >
              Remove all movement
            </button>
          </div>
        )}
      </Group>
    </>
  );
}

function ClipValue({
  index,
  clip,
  end,
  label,
}: {
  index: number;
  clip: ClipConfig;
  end: 'from' | 'to';
  label: string;
}) {
  const { factor, unit, low, high, step } = TARGETS[clip.target];
  return (
    <Scale
      path={`animation.clips.${index}.${end}`}
      label={label}
      factor={factor}
      unit={unit}
      step={step}
      from={low}
      to={high}
    />
  );
}
