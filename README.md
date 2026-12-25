# Grooveframe

Realistic vinyl records and their packaging, live in the browser. Give it the artwork and it draws the sleeve, the pressing,
the shrink-wrap and the light on them. Visitors turn it; an animation or your own code opens it and takes the record out.

**[See it](https://jmjhocquard.github.io/grooveframe-next/)** ·
[Studio](https://jmjhocquard.github.io/grooveframe-next/studio/) ·
[Guide](https://jmjhocquard.github.io/grooveframe-next/guide/start.html)

![Covers and records drawn by Grooveframe](docs/pictures/records.webp)

```html
<script type="module" src="https://jmjhocquard.github.io/grooveframe-next/v1/grooveframe.js"></script>

<groove-frame front="cover.jpg" vinyl="#c93a22" camera="record-out" alt="Signal Garden, on red vinyl">
  <img src="cover.jpg" alt="Signal Garden, front cover">
</groove-frame>
```

![A splatter record slides out of its sleeve, turns and slides back in](docs/pictures/reveal.webp)

## What it draws

- **Records** of 7, 10 and 12 inches: black, coloured and clear vinyl, marble, splatter, swirl, segments, colour in colour, picture discs
- **Packages:** sleeves, gatefolds and boxes with real board, inner sleeves, six finishes, foil, spot varnish, embossing
- **Shrink-wrap** with folds, weld and tension, and up to twelve stickers on film or board
- **Light** from softboxes, ten views, thirteen ready-made animations and a timeline
- **Exports:** pictures up to 16384 pixels on a side, MP4 and WebM where the browser can write them, numbered pictures

## Studio

Lay out a record without writing code: artwork, vinyl, package, shrink-wrap, stickers, light, view and movement. Save pictures and films, or
copy the code for your website. [Open the studio](https://jmjhocquard.github.io/grooveframe-next/studio/); your work stays in your browser.

![The studio with a splatter record selected: its parts on the left, the product on the right](docs/pictures/studio.webp)

## Packages

| Package | For |
|---|---|
| [`@grooveframe/viewer`](packages/viewer) | The element `<groove-frame>` for any page, and stand-alone files |
| [`@grooveframe/react`](packages/react) | The React component |
| [`@grooveframe/export`](packages/export) | Films and numbered pictures |
| [`@grooveframe/presets`](packages/presets) | Ten scenes with original artwork |
| [`@grooveframe/core`](packages/core) | The configuration format, without drawing |
| [`@grooveframe/renderer`](packages/renderer) | The engine by itself |

[Examples](examples) show plain HTML, TypeScript, React, Vue, Svelte, Astro, WordPress with WooCommerce, and Shopify.

## Work on it

Node 22.18 or newer and pnpm.

```shell
pnpm install
pnpm check          # lint, types, unit tests
pnpm build
pnpm test:browser   # after pnpm exec playwright install
pnpm site           # the public site, into apps/site/dist
```

[How it is built](docs/DESIGN.md), [what it is measured against](docs/REFERENCES.md) and [how to contribute](CONTRIBUTING.md).

## Licence

[MIT](LICENSE). Pictures and films you make with it are yours. [Third parties](https://jmjhocquard.github.io/grooveframe-next/guide/releases.html).
