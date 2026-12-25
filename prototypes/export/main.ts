/** Exports films in a real browser, with stills of the same moments, so that another decoder can compare them. */
import { createAnimation, parseConfig } from '@grooveframe/core';
import { exportVideo, videoSupport } from '@grooveframe/export';
import { presetConfig } from '@grooveframe/presets';
import { acquireHost, ProductView } from '@grooveframe/renderer/internal';
import { gpuName, run, saveCanvas } from '../shared/capture-client.js';

const query = new URLSearchParams(location.search);
const size = Number(query.get('size') ?? 720);
const fps = Number(query.get('fps') ?? 30);

const save = (blob: Blob, name: string) =>
  fetch(`/__capture/image?name=${encodeURIComponent(name)}`, { method: 'POST', body: blob });

await run(async () => {
  const canvas = document.createElement('canvas');
  document.body.append(canvas);
  const view = new ProductView(canvas);
  const { config } = parseConfig(presetConfig(query.get('preset') ?? 'gatefold'));
  const animation = createAnimation('turntable', config, { duration: 2 });
  await view.apply({ ...config, animation });
  const films: unknown[] = [];
  for (const [name, options] of [
    ['film.mp4', { format: 'mp4', transparent: false }],
    ['film.webm', { format: 'webm', transparent: false }],
    ['clear.webm', { format: 'webm', transparent: true }],
  ] as const) {
    const started = performance.now();
    const blob = await exportVideo(view, { width: size, height: size, fps, samples: 8, ...options });
    films.push({ name, type: blob.type, bytes: blob.size, ms: Math.round(performance.now() - started) });
    await save(blob, name);
  }
  for (const index of [0, 7, 22])
    await saveCanvas(
      await view.still({ width: size, height: size, samples: 8, time: index / fps, transparent: false }),
      `still-${index}.png`,
    );
  return {
    gpu: gpuName(acquireHost().renderer.getContext()),
    support: await videoSupport(size, size, fps),
    large: await videoSupport(3840, 3840, fps),
    films,
  };
});
