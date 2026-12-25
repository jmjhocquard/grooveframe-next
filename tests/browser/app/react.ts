import { Grooveframe, type GrooveframeElement, type GrooveframeProps } from '@grooveframe/react';
import { createElement as h, StrictMode } from 'react';
import { createRoot, hydrateRoot } from 'react-dom/client';
import { renderToString } from 'react-dom/server';

const seen: string[] = [];
const elements: (GrooveframeElement | null)[] = [];
const page = (props: GrooveframeProps) =>
  h(
    StrictMode,
    null,
    h(
      Grooveframe,
      {
        alt: 'Record in React',
        className: 'cover',
        ref: (element) => {
          elements.push(element);
        },
        onReady: ({ config }) => seen.push(`ready ${config.seed}`),
        onError: ({ error }) => seen.push(`error ${error.message}`),
        ...props,
      },
      h('p', null, 'No picture'),
    ),
  );

const root = document.querySelector('#root') as HTMLElement;
let show: (props: GrooveframeProps) => void;
if (location.search === '?server') {
  const props: GrooveframeProps = { config: { seed: 7 } };
  root.innerHTML = renderToString(page(props));
  document.documentElement.dataset['markup'] = root.innerHTML;
  const hydrated = hydrateRoot(root, page(props), {
    onRecoverableError: (error) => seen.push(`mismatch ${String(error)}`),
  });
  show = (next) => hydrated.render(page(next));
} else {
  const client = createRoot(root);
  show = (next) => client.render(page(next));
}
Object.assign(globalThis, { react: { show, seen, elements } });
document.documentElement.dataset['loaded'] = 'true';
