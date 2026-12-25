All packages are ES modules with type declarations. The names on this page and the types that go with them are public; anything under `/internal` may change in every release.

## @grooveframe/viewer

::install viewer

| Name | Does |
|---|---|
| `defineGrooveframe()` | Registers `<groove-frame>`. Can be called twice, and on a server, where it does nothing |
| `mount(target, config, options)` | Adds a record to an element of the page and returns it. Options: `alt`, `interaction`, `controls`, `loading`, `poster`, `paused` |
| `GrooveframeElement` | The class of the element, with `labels` |

Types: `GrooveframeConfig` and `GrooveframeInput`, the format in full and as you write it; `MountOptions`, `GrooveframeEventMap`, `GrooveframeLabels`, `PartHit`, `SceneNote`, `Issue`, `StillOptions`, `SequenceOptions`, `SequenceFrame`.

`import '@grooveframe/viewer/auto'` registers the element by itself.

From `@grooveframe/viewer/embed`:

| Name | Does |
|---|---|
| `embedUrl(config, options)` | Address for an [iframe](iframe.html). Options: `page`, `alt`, `interaction`, `controls`, `poster` |
| `encodeConfig(config)`, `decodeConfig(text)` | A configuration as text that fits into an address, and back |

## @grooveframe/react

`Grooveframe` takes `config`, the [attributes](element.html) of the element, of the shorthands only `animation`, and `onReady`, `onNotes`, `onError`, `onPlay`, `onPause`, `onView`. Its `ref` is the element.

## @grooveframe/export

| Name | Does |
|---|---|
| `videoSupport(width, height, fps)` | Which formats this browser can write at a size |
| `exportVideo(source, options)` | A film as MP4 or WebM |
| `exportPictures(source, options)` | Numbered pictures in a ZIP file |

## @grooveframe/presets

| Name | Does |
|---|---|
| `PRESETS` | Every scene with `id`, `title`, `about` and `config` |
| `presetConfig(id, folder)` | A scene ready to show. `folder` is where you host the artwork, if not beside the package |

## @grooveframe/core

The format, without any drawing. It runs in browsers and on servers.

| Name | Does |
|---|---|
| `parseConfig(input)` | Completes and checks a configuration: `{ config, issues }`. Never throws |
| `compactConfig(config)` | Its short form, without what equals the defaults |
| `configJsonSchema()` | The format as JSON Schema |
| `CONFIG_VERSION` | Version of the format |
| `artworkOf(config, slot, record)` | What a face shows: the record's own artwork, or the shared one |
| `createAnimation(name, scene, options)` | A [ready-made animation](movement.html) for a scene |
| `ANIMATION_NAMES`, `animationLabel(name)`, `animationFits(name, config)` | Which there are, their titles, and whether one suits a scene |
| `basePose(config)`, `poseAt(config, seconds)` | Where everything stands, at rest and at a moment of the animation |
| `CAMERA_PRESETS` | Poses of the views |
| `ARTWORK_SLOTS`, `RECORD_SLOTS`, `PACKAGING_TYPES`, `VINYL_PATTERNS`, `FINISHES`, `STICKER_SHAPES`, `STICKER_MATERIALS`, `CAMERAS`, `LIGHTINGS` | The values that settings take, for menus of your own |

## @grooveframe/renderer

The engine behind the element. `ProductView` draws a product on a canvas that you manage:

```ts
import { parseConfig } from '@grooveframe/core';
import { ProductView } from '@grooveframe/renderer';

const view = new ProductView(canvas);
view.resize(1200, 1200);
await view.apply(parseConfig(scene).config);
view.setPose({ ...view.pose, yaw: 30 }); // stays until the next configuration
// later
view.dispose();
```

Prefer the element where you can: it adds loading near the screen, keyboard, words for screen readers and a fallback.
