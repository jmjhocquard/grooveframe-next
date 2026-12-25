For site builders that take an iframe but no script. The studio writes this code for you, under Export.

```html
<iframe
  src="{site}v1/embed.html?src=https%3A%2F%2Fexample.com%2Frecord.json&alt=Signal%20Garden"
  title="Signal Garden"
  style="width: 100%; aspect-ratio: 1; border: 0"
  loading="lazy"></iframe>
```

The server of that file has to allow the address where `embed.html` lies, as for [images](hosting.html).

The configuration can also travel in the address itself, behind the `#`. That part is never sent to a server.

```ts
import { embedUrl } from '@grooveframe/viewer/embed';

frame.src = embedUrl(config, { page: '{site}v1/embed.html', alt: 'Signal Garden' });
```

Images need public addresses here. On a page, `embedUrl` completes short ones as seen from that page; on a server, write them in full. Further, pictures embedded in a configuration are too long for an address, and `embedUrl` says so instead of cutting it. The page also takes `interaction`, `controls` and `poster` in its query, with the meaning they have on [the element](element.html).

## Messages

The page around the frame can steer it:

```js
const tell = (message) => frame.contentWindow.postMessage(message, '*');

addEventListener('message', (event) => {
  if (event.source !== frame.contentWindow) return;
  if (event.data?.grooveframe === 'loaded') tell({ grooveframe: 'config', config });
  if (event.data?.grooveframe === 'ready') console.log('on screen');
});
playButton.onclick = () => tell({ grooveframe: 'play' });
```

It takes `config`, `play` and `pause`, and reports `loaded`, `ready`, `notes` with the `issues` and `notes` of [the event](element.html), `error` with a `message`, `play` and `pause`. Listen for `notes` while you build a page: they tell when a cover is missing because its server does not allow the frame. When the configuration comes from `?src=`, `error` does not say why; the frame does. A message sent before `loaded` is lost. Add the listener before you set the address of the frame. The page listens only to the page that holds it.
