/** Renders complete configurations through the public engine, for captures and reviews. */
import { type GrooveframeInput, parseConfig } from '@grooveframe/core';
import { presetConfig } from '@grooveframe/presets';
import { acquireHost, ProductView } from '@grooveframe/renderer/internal';
import { type Cover, drawCover } from '../shared/artwork.js';
import { captureQuery, gpuName, run, saveCanvas } from '../shared/capture-client.js';

interface Shot {
  readonly name: string;
  readonly config?: GrooveframeInput;
  /** A preset to start from. The configuration, if any, is laid on top, part by part. */
  readonly preset?: string;
  readonly width?: number;
  readonly height?: number;
  readonly samples?: number;
  /** Pictures of the animation instead: so many a second, for so many seconds. They are called name-000 and so on. */
  readonly film?: { readonly rate: number; readonly seconds: number };
}

/** In a shot, "@signal" stands for one of the test covers. */
const urls = new Map<string, string>();
async function cover(name: string): Promise<string> {
  let url = urls.get(name);
  if (!url) {
    const blob = await new Promise<Blob | null>((done) => drawCover(name.slice(1) as Cover).toBlob(done));
    url = URL.createObjectURL(blob as Blob);
    urls.set(name, url);
  }
  return url;
}
async function resolve(value: unknown): Promise<unknown> {
  if (typeof value === 'string' && value.startsWith('@')) return cover(value);
  if (Array.isArray(value)) return Promise.all(value.map(resolve));
  if (typeof value === 'object' && value !== null)
    return Object.fromEntries(
      await Promise.all(Object.entries(value).map(async ([k, v]) => [k, await resolve(v)] as const)),
    );
  return value;
}

await run(async () => {
  const query = await captureQuery();
  const shots: Shot[] = JSON.parse(query.get('shots') ?? '[]');
  const canvas = document.createElement('canvas');
  document.body.append(canvas);
  const view = new ProductView(canvas);
  const report: unknown[] = [];
  for (const shot of shots) {
    const own = (await resolve(shot.config ?? {})) as Record<string, object>;
    const base = (shot.preset ? presetConfig(shot.preset) : {}) as Record<string, object>;
    const mixed = Object.fromEntries(
      Object.entries(own).map(([key, value]) => [
        key,
        typeof value === 'object' && !Array.isArray(value) ? { ...base[key], ...value } : value,
      ]),
    );
    const { config, issues } = parseConfig({ ...base, ...mixed });
    const started = performance.now();
    const notes = await view.apply(config);
    const { basePose, poseAt } = await import('@grooveframe/core');
    const draw = () =>
      view.still({
        width: shot.width ?? 1000,
        height: shot.height ?? 1000,
        samples: shot.samples ?? 16,
      });
    if (shot.film)
      for (let i = 0; i < shot.film.rate * shot.film.seconds; i++) {
        view.setPose(poseAt(config, i / shot.film.rate));
        await saveCanvas(await draw(), `${shot.name}-${String(i).padStart(3, '0')}.png`);
      }
    else {
      view.setPose(basePose(config));
      await saveCanvas(await draw(), `${shot.name}.png`);
    }
    report.push({ name: shot.name, ms: Math.round(performance.now() - started), issues, notes });
  }
  const host = acquireHost();
  return { gpu: gpuName(host.renderer.getContext()), shots: report };
});
