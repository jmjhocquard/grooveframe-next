/** A shelf of many records. They share one graphics context and are only drawn when they come near the screen. */
import { PRESETS, presetConfig } from '@grooveframe/presets';
import { mount } from '@grooveframe/viewer';

const shelf = document.querySelector('#shelf') as HTMLUListElement;
for (const { id, title, about } of PRESETS) {
  const item = document.createElement('li');
  mount(item, presetConfig(id, '/artwork'), { alt: about, controls: 'none' });
  const name = document.createElement('h2');
  name.textContent = title;
  item.append(name);
  shelf.append(item);
}
