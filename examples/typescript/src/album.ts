/** An album page whose record follows the text. */
import { presetConfig } from '@grooveframe/presets';
import { type GrooveframeInput, mount } from '@grooveframe/viewer';

const { animation: _, camera: __, ...album } = presetConfig('gatefold', '/artwork');
const scenes: Record<string, GrooveframeInput> = {
  cover: { ...album, camera: { preset: 'three-quarter' } },
  inside: { ...album, camera: { preset: 'open-gatefold' } },
  record: { ...album, camera: { preset: 'record-out' } },
};
const record = mount(document.querySelector('#stage') as Element, scenes['cover'] as GrooveframeInput, {
  alt: 'Night Freight: gatefold sleeve and record',
  loading: 'eager',
});

const watcher = new IntersectionObserver(
  (entries) => {
    const seen = entries.find((entry) => entry.isIntersecting)?.target as HTMLElement | undefined;
    const scene = scenes[seen?.dataset['scene'] ?? ''];
    if (scene) record.config = scene;
  },
  { rootMargin: '-45% 0px' },
);
for (const section of document.querySelectorAll('[data-scene]')) watcher.observe(section);
