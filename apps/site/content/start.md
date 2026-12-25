WordPress or Shopify? There is [a plugin and a theme section](cms.html). A site builder that takes no scripts? Use [an iframe](iframe.html). React, Vue, Svelte or Astro? See [Frameworks](frameworks.html).

## With two tags

Any page that can hold a script can hold a record. No build step, no other library:

```html
<script type="module"
  src="{site}v1/grooveframe.js"></script>
<style>groove-frame { display: block; aspect-ratio: 1 }</style>

<groove-frame
  front="{site}artwork/signal/front.svg"
  vinyl="#c93a22"
  camera="record-out"
  alt="Signal Garden, on red vinyl">
  <img src="{site}artwork/signal/front.svg"
    alt="Signal Garden, front cover">
</groove-frame>
```

That works as it stands. Then put the address of your own cover in place of ours, both times.

The first file is about 6 KB. The engine, about 200 KB compressed, follows when a record comes near the screen. The picture inside the element shows until then, and stays if the browser cannot draw the record.

`{site}v1/grooveframe.js` always loads the newest release of version 1. To stay on one release, write its number instead, such as `v{version}/`; those files never change. To avoid depending on this site, [host them yourself](hosting.html).

The style keeps the place free until the script arrives, so that the page does not jump. The element takes any size:

```css
groove-frame { width: 100%; aspect-ratio: 4 / 3; }
```

## With a configuration

Attributes cover the usual cases. Everything else is a configuration in JSON, written inside the element:

```html
<groove-frame alt="Ninety Minutes of Shade, sealed">
  <script type="application/json">
    {
      "artwork": { "front": { "src": "cover.jpg" } },
      "film": { "enabled": true },
      "stickers": [{ "text": "180 g vinyl", "color": "#f0b06c" }]
    }
  </script>
</groove-frame>
```

or kept in a file, with `<groove-frame src="record.json" alt="…"></groove-frame>`. Image paths in a file are relative to that file. The file can be up to 2 MB, so give images their own files rather than packing them into it.

Nobody has to write this by hand: the [studio](../studio/) shows the record while you change it, and hands you the finished code under Export.

A setting that you leave out has a sensible default. A number outside its range becomes the nearest one allowed, anything else that is wrong becomes the default, and the event `grooveframe:notes` lists what was changed. JSON that cannot be read, for example because a comma is missing, shows no record: the picture inside the element stays, and `grooveframe:error` says why. While you build a page, let it tell you:

```js
for (const name of ['grooveframe:notes', 'grooveframe:error'])
  addEventListener(name, (event) => console.warn(event.target, event.detail));
```

Editors help too when a file names the description of the format:

```json
{ "$schema": "{site}v1/schema.json", "size": 7 }
```

## With a bundler

::install viewer

```ts
import { mount } from '@grooveframe/viewer';

const record = mount(document.querySelector('#stage')!, {
  artwork: { front: { src: '/cover.jpg' } },
  records: [{ colors: [{ color: '#c93a22' }] }],
  camera: { preset: 'record-out' },
}, { alt: 'Signal Garden, on red vinyl' });

record.addEventListener('grooveframe:ready', () => console.log('on screen'));
```

Change `record.config` at any time; only the changed parts are drawn anew. Remove the element from the page and its memory is freed.

## Ready-made scenes

The package `@grooveframe/presets` holds the scenes of the start page with their artwork. Copy its folder `artwork` to the public files of your site, and say where it is:

::install viewer presets

```ts
import { presetConfig } from '@grooveframe/presets';

record.config = presetConfig('gatefold', '/artwork');
```

::presets
