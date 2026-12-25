/** Small drawings of pressed patterns in the record's own colours. They name a pattern; the stage shows it. */
import type { GrooveframeConfig, RecordConfig } from '@grooveframe/core';
import { artworkOf, createRandom } from '@grooveframe/core/internal';
import { useId } from 'react';
import { areaOf, imageStyle, useHeld } from './flat.js';

/** Pellets drag a tail behind them as the press closes: a round head outside, a thinner streak towards the middle. */
const DROPS = (() => {
  const random = createRandom(7);
  return Array.from({ length: 46 }, (_, i) => {
    const angle = ((i + 0.9 * random.next()) / 46) * 360;
    const head = 21 + random.next() ** 1.3 * 28;
    const r = 0.9 + random.next() ** 2 * 1.9;
    const tail = Math.max(head - 9 - random.next() * 22, 15);
    return { angle, head, r, tail: `M${head} ${-r}L${tail} ${-r / 2}V${r / 2}L${head} ${r}Z`, i };
  });
})();
/** A puddle stirred once: a band that turns as it runs outwards, `from` and `to` in turns. */
const band = (from: number, to: number) => {
  const edge = (turn: number) =>
    Array.from({ length: 19 }, (_, i) => {
      const r = 14 + i * 2.2;
      const angle = (turn + 1.5 * Math.sqrt(r / 50)) * 6.2832;
      return `${(50 + r * Math.cos(angle)).toFixed(1)} ${(50 + r * Math.sin(angle)).toFixed(1)}`;
    });
  // Round the rim there is nothing to see beyond the disc, so the far corner may lie outside it.
  const middle = (from + to) / 2 + 1.5 * Math.sqrt(1.07);
  const far = `${50 + 90 * Math.cos(middle * 6.2832)} ${50 + 90 * Math.sin(middle * 6.2832)}`;
  return `M${edge(from).join('L')}L${far}L${edge(to).reverse().join('L')}Z`;
};
const wedge = (from: number, to: number) => {
  const at = (turn: number) => `${50 + 60 * Math.sin(turn * 6.2832)} ${50 - 60 * Math.cos(turn * 6.2832)}`;
  return `M50 50L${at(from)}A60 60 0 ${to - from > 0.5 ? 1 : 0} 1 ${at(to)}Z`;
};

export function Disc({
  config,
  record,
  index,
  pattern = record.pattern,
}: {
  config: GrooveframeConfig;
  record: RecordConfig;
  index: number;
  pattern?: RecordConfig['pattern'];
}) {
  const id = useId();
  const colours = record.colors.map(({ color }) => color);
  const base = colours[0] ?? '#0a0a0b';
  // A pattern needs a second colour to be recognised, even before one is chosen.
  const others = colours.length > 1 ? colours.slice(1) : ['#8f9192'];
  const other = (i: number) => others[i % others.length] as string;
  const art = artworkOf(config, 'discA', index);
  const picture = useHeld(pattern === 'picture' ? art?.src : undefined);
  return (
    <span className="disc">
      {picture && art && (
        <img
          src={picture.address}
          alt=""
          draggable={false}
          style={imageStyle(areaOf(config, 'discA'), picture, art)}
        />
      )}
      <svg viewBox="0 0 100 100" aria-hidden="true">
        <clipPath id={id}>
          <circle cx="50" cy="50" r="50" />
        </clipPath>
        <g clipPath={`url(#${id})`}>
          {!picture && <rect width="100" height="100" fill={base} />}
          {pattern === 'splatter' &&
            DROPS.map(({ angle, head, r, tail, i }) => (
              <g key={i} transform={`translate(50 50) rotate(${angle})`} fill={other(i)}>
                <path d={tail} opacity=".6" />
                <circle cx={head} r={r} />
              </g>
            ))}
          {pattern === 'segments' &&
            others.map((colour, i) => (
              <path
                // biome-ignore lint/suspicious/noArrayIndexKey: a wedge has no other identity than its place
                key={i}
                d={wedge((i + 1) / (others.length + 1), (i + 2) / (others.length + 1))}
                fill={colour}
              />
            ))}
          {pattern === 'core' && <circle cx="50" cy="50" r="33" fill={other(0)} />}
          {pattern === 'swirl' &&
            others.map((colour, i) => (
              <path
                // biome-ignore lint/suspicious/noArrayIndexKey: a band has no other identity than its place
                key={i}
                d={band((i + 1) / (others.length + 1), (i + 2) / (others.length + 1))}
                fill={colour}
              />
            ))}
          {pattern === 'marble' &&
            [
              'M-5 30C20 12 34 44 58 26S92 20 108 34V48C84 34 72 52 50 44S16 40-5 52Z',
              'M-5 78C18 62 40 88 62 70S90 68 108 80V90C84 80 70 96 48 88S14 82-5 90Z',
              'M20 -5C28 14 12 30 24 50S20 82 30 105H22C10 84 14 66 12 50S14 14 10 -5Z',
            ].map((d, i) => <path key={d} d={d} fill={other(i)} opacity=".8" />)}
          <circle cx="50" cy="50" r="16.6" fill={record.labelColor} />
          <circle cx="50" cy="50" r="2.4" fill="var(--panel)" />
        </g>
        <circle cx="50" cy="50" r="49.6" fill="none" stroke="#fff" strokeOpacity=".22" strokeWidth=".8" />
      </svg>
    </span>
  );
}
