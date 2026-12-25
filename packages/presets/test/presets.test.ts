import { existsSync } from 'node:fs';
import { basePose, parseConfig, poseAt } from '@grooveframe/core';
import { expect, test } from 'vitest';
import { PRESETS, presetConfig } from '../src/index.js';

test.each(PRESETS.map((preset) => [preset.id, preset] as const))('%s is valid and complete', (id, preset) => {
  expect(parseConfig(preset.config).issues).toEqual([]);
  const images: string[] = [];
  JSON.stringify(presetConfig(id), (key, value) => {
    if (['src', 'foil', 'emboss', 'spotGloss'].includes(key) && value) images.push(value);
    return value;
  });
  expect(images.length).toBeGreaterThan(0);
  expect(images.filter((image) => !existsSync(new URL(image)))).toEqual([]);
});

test('names are unique, unknown ones are explained, and artwork can live elsewhere', () => {
  expect(new Set(PRESETS.map((preset) => preset.id)).size).toBe(PRESETS.length);
  expect(() => presetConfig('nothing')).toThrow(/sealed, splatter/);
  expect(presetConfig('sealed', 'https://cdn.example/art').artwork?.front?.src).toBe(
    'https://cdn.example/art/shade/front.svg',
  );
});

test.each(PRESETS.filter((preset) => preset.config.animation).map((preset) => [preset.id, preset] as const))(
  'the animation of %s begins and ends in the view of the preset',
  (_, preset) => {
    const { config } = parseConfig(preset.config);
    const view = basePose(config);
    for (const time of [0, config.animation.duration]) {
      const { yaw, pitch, zoom, panX, panY } = poseAt(config, time);
      expect({ yaw, pitch, zoom, panX, panY }).toEqual({
        yaw: view.yaw,
        pitch: view.pitch,
        zoom: view.zoom,
        panX: view.panX,
        panY: view.panY,
      });
    }
  },
);
