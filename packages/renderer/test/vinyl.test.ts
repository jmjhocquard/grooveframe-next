import { parseConfig } from '@grooveframe/core';
import { expect, test } from 'vitest';
import { vinylTint } from '../src/scene.js';

const tint = (record: object) => vinylTint(parseConfig({ records: [record] }).config.records[0]);

test('solid vinyl and picture discs block light completely', () => {
  expect(tint({})).toBeUndefined();
  expect(tint({ colors: [{ color: '#ff0000', opacity: 1 }] })).toBeUndefined();
  expect(tint({ pattern: 'picture', colors: [{ opacity: 0 }] })).toBeUndefined();
});

test('clear vinyl lets light of its own colour through, less when it is thicker or holds more pigment', () => {
  const red = tint({ colors: [{ color: '#c02848', opacity: 0.4 }] });
  expect(red?.x).toBeGreaterThan(3 * (red?.y ?? 1));
  expect(red?.x).toBeLessThan(1);
  expect(tint({ weight: 'heavy', colors: [{ color: '#c02848', opacity: 0.4 }] })?.x).toBeLessThan(
    red?.x ?? 0,
  );
  expect(tint({ colors: [{ color: '#c02848', opacity: 0.8 }] })?.x).toBeLessThan((red?.x ?? 0) / 2);
});

test('without pigment the colour no longer matters', () => {
  const none = tint({ colors: [{ color: '#30343a', opacity: 0 }] });
  expect(none?.x).toBeCloseTo(0.73);
  expect(none?.x).toBe(tint({ colors: [{ color: '#ff0000', opacity: 0 }] })?.y);
});

test('smoke stays a window', () => {
  expect(tint({ colors: [{ color: '#30343a', opacity: 0.35 }] })?.y).toBeGreaterThan(0.15);
});
