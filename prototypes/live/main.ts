/**
 * Can the studio edit through the public element? Drags one value at a time as a slider would, a new configuration in every frame,
 * and measures how long the page is blocked, and how long the picture takes after a single change.
 */
import type { GrooveframeInput } from '@grooveframe/core';
import { presetConfig } from '@grooveframe/presets';
import { acquireHost } from '@grooveframe/renderer/internal';
import { mount } from '@grooveframe/viewer';
import { gpuName, run } from '../shared/capture-client.js';

const frame = () => new Promise<number>((next) => requestAnimationFrame(next));
const base = presetConfig('sealed');
const sticker = base.stickers?.[0] ?? {};
const edits: Record<string, (t: number) => GrooveframeInput> = {
  'vinyl colour': (t) => ({
    ...base,
    records: [{ colors: [{ color: `#${(16 + Math.round(t * 200)).toString(16)}2030` }] }],
  }),
  'print finish': (t) => ({ ...base, packaging: { ...base.packaging, finish: t > 0.5 ? 'gloss' : 'matte' } }),
  'spine depth': (t) => ({ ...base, packaging: { ...base.packaging, spine: 3 + t * 6 } }),
  'film tension': (t) => ({ ...base, film: { enabled: true, tension: t } }),
  'sticker position': (t) => ({ ...base, stickers: [{ ...sticker, x: -100 + 200 * t }] }),
  'artwork zoom': (t) => ({
    ...base,
    artwork: { ...base.artwork, front: { src: base.artwork?.front?.src ?? '', zoom: 1 + t } },
  }),
  'light turn': (t) => ({ ...base, lighting: { rotation: t * 60 } }),
  yaw: (t) => ({ ...base, pose: { yaw: t * 40 } }),
};

await run(async () => {
  const element = mount(document.body, base, { loading: 'eager', alt: '' });
  element.style.cssText = 'display:block;width:1200px;height:900px';
  await element.ready;
  const canvas = element.shadowRoot?.querySelector('canvas') as HTMLCanvasElement;
  const stage = canvas.parentElement as HTMLElement;
  let flashes = 0;
  new MutationObserver(() => {
    if (!stage.classList.contains('shown')) flashes++;
  }).observe(stage, { attributes: true });
  element.turnTo(25, 5);
  const report: Record<string, unknown> = {};
  for (const [name, edit] of Object.entries(edits)) {
    // The first change may build something new; it is counted apart.
    let began = performance.now();
    element.config = edit(0);
    await element.ready;
    const first = performance.now() - began;
    const singles: number[] = [];
    for (const t of [0.3, 0.6, 0.9]) {
      began = performance.now();
      element.config = edit(t);
      await element.ready;
      singles.push(performance.now() - began);
      await frame();
    }
    const gaps: number[] = [];
    let last = await frame();
    for (let i = 1; i <= 45; i++) {
      element.config = edit(i / 45);
      const now = await frame();
      gaps.push(now - last);
      last = now;
    }
    began = performance.now();
    await element.ready;
    gaps.sort((a, b) => a - b);
    report[name] = {
      first: Math.round(first),
      single: singles.map(Math.round),
      frameMedian: Math.round(gaps[22] ?? 0),
      frameWorst: Math.round(gaps.at(-1) ?? 0),
      settle: Math.round(performance.now() - began),
    };
  }
  return { gpu: gpuName(acquireHost().renderer.getContext()), flashes, report };
});
