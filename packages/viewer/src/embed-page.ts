/**
 * The page behind an iframe. Takes its configuration from the part after "#", from `?src=` or from a message of the page
 * around it: `frame.contentWindow.postMessage({ grooveframe: 'config', config }, '*')`. Also takes `play` and `pause`, and
 * reports `loaded`, `ready`, `notes`, `error`, `play` and `pause` the same way.
 */
import { decodeConfig } from './embed.js';
import type { GrooveframeElement } from './index.js';
import { defineGrooveframe } from './index.js';

defineGrooveframe();
const query = new URLSearchParams(location.search);
const element = document.createElement('groove-frame') as GrooveframeElement;
for (const name of ['src', 'alt', 'interaction', 'controls', 'poster'])
  if (query.has(name)) element.setAttribute(name, query.get(name) as string);
document.title = query.get('alt') || 'Vinyl record';

const tell = (type: string, detail: object = {}) => {
  if (parent !== window) parent.postMessage({ grooveframe: type, ...detail }, '*');
};
const fail = (error: Error) => {
  const note = document.querySelector('#problem') as HTMLElement;
  note.textContent = error.message;
  note.hidden = false;
  // The visitor reads the reason above. The page around this one may belong to someone else, who must not learn through
  // it what an address on this server answers.
  tell('error', { message: query.has('src') ? 'The configuration cannot be shown.' : error.message });
};
element.addEventListener('grooveframe:ready', () => {
  (document.querySelector('#problem') as HTMLElement).hidden = true;
  tell('ready');
});
element.addEventListener('grooveframe:notes', ({ detail: { issues, notes } }) =>
  tell('notes', { issues, notes }),
);
element.addEventListener('grooveframe:error', ({ detail }) => fail(detail.error));
element.addEventListener('grooveframe:play', () => tell('play'));
element.addEventListener('grooveframe:pause', () => tell('pause'));

/** Shows a configuration. Until there is one that can be read, no record appears: a default one would mislead. */
const show = (config: unknown) => {
  element.config = config as NonNullable<GrooveframeElement['config']>;
  if (!element.isConnected) document.body.append(element);
};
const read = () => {
  const packed = location.hash.slice(1);
  if (!packed) return;
  try {
    show(decodeConfig(packed));
  } catch (error) {
    fail(error as Error);
  }
};
addEventListener('hashchange', read);
addEventListener('message', (event: MessageEvent<{ grooveframe?: string; config?: unknown } | null>) => {
  // Only the page around this one may steer it.
  if (event.source !== parent || typeof event.data !== 'object' || event.data === null) return;
  const { grooveframe, config } = event.data;
  if (grooveframe === 'config') show(config);
  else if (grooveframe === 'play') element.play();
  else if (grooveframe === 'pause') element.pause();
});
read();
if (query.has('src') && !element.isConnected) document.body.append(element);
tell('loaded');
