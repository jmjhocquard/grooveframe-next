/** A product page: choose a pressing, watch a movement, save a picture or a film. */
import { ANIMATION_NAMES, animationLabel, createAnimation, type GrooveframeInput } from '@grooveframe/core';
import { exportVideo, videoSupport } from '@grooveframe/export';
import { presetConfig } from '@grooveframe/presets';
import { mount } from '@grooveframe/viewer';

const find = <T extends Element>(selector: string) => document.querySelector<T>(selector) as T;
const state = find<HTMLOutputElement>('#state');

const base = presetConfig('splatter', '/artwork');
const pressings: Record<string, NonNullable<GrooveframeInput['records']>> = {
  Black: [{}],
  Red: [{ colors: [{ color: '#b3261e' }] }],
  Splatter: base.records ?? [{}],
};

let config: GrooveframeInput = base;
const record = mount(find('#stage'), config, { alt: 'Signal Garden, sleeve and record', loading: 'eager' });

for (const [name, records] of Object.entries(pressings)) {
  const label = document.createElement('label');
  const input = Object.assign(document.createElement('input'), {
    type: 'radio',
    name: 'pressing',
    checked: name === 'Splatter',
  });
  input.addEventListener('change', () => {
    config = { ...config, records };
    record.config = config;
  });
  label.append(input, ` ${name}`);
  find('#pressings').append(label);
}

const movement = find<HTMLSelectElement>('#movement');
movement.append(
  new Option('None', ''),
  ...ANIMATION_NAMES.map((name) => new Option(animationLabel(name), name)),
);
movement.addEventListener('change', () => {
  const name = ANIMATION_NAMES.find((each) => each === movement.value);
  const { animation: _, ...still } = config;
  config = name ? { ...still, animation: createAnimation(name, still) } : still;
  record.config = config;
});

const save = (blob: Blob, name: string) => {
  const link = Object.assign(document.createElement('a'), {
    href: URL.createObjectURL(blob),
    download: name,
  });
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 10_000);
};
/** Runs one job at a time and says how it went. */
const work = (button: HTMLButtonElement, job: () => Promise<void>) =>
  button.addEventListener('click', async () => {
    button.disabled = true;
    try {
      await job();
      state.value = 'Saved.';
    } catch (error) {
      state.value = error instanceof Error ? error.message : String(error);
    } finally {
      button.disabled = false;
    }
  });

work(find('#picture'), async () => save(await record.toBlob({ width: 2000, height: 2000 }), 'record.png'));
work(find('#film'), async () => {
  const size = { width: 720, height: 720 };
  const format = (await videoSupport(size.width, size.height)).mp4 ? 'mp4' : 'webm';
  const film = await exportVideo(record, {
    ...size,
    format,
    animation: createAnimation(
      ANIMATION_NAMES.find((name) => name === movement.value) ?? 'turntable',
      config,
    ),
    onProgress: (share) => {
      state.value = `${Math.round(share * 100)} %`;
    },
  });
  save(film, `record.${format}`);
});
