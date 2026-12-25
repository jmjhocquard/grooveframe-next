```html
<groove-frame src="record.json" alt="Signal Garden, sealed" animation="sway"></groove-frame>
```

The configuration comes from the property `config` if it is set, otherwise from the file in `src` or the JSON inside the element. Shorthand attributes go on top of all three.

## Attributes

| Attribute | Values | Meaning |
|---|---|---|
| `alt` | text | Description for people who do not see the picture. Always give one |
| `src` | address | File with a configuration |
| `poster` | address | Picture shown until the record is ready. Content inside the element does the same |
| `loading` | `lazy`, `eager` | When to load. `lazy` waits until the element comes near the screen |
| `interaction` | `drag`, `follow`, `none` | Turn by dragging, lean towards the mouse, or stay still |
| `controls` | `auto`, `always`, `full`, `none` | Buttons on hover and focus, all the time, all the time with two more for zooming, or never. On touch screens, `auto` always shows the buttons |
| `paused` | present or not | Do not start the animation |

## Shorthands

| Attribute | Stands for |
|---|---|
| `front`, `back`, `spine`, `label` | Images for these faces; `label` is side A |
| `vinyl` | One colour for solid vinyl, or up to four, separated by spaces, for a splatter. Replaces the `records` of the configuration |
| `packaging` | `packaging.type` |
| `film` | Shrink-wrap, unless its value is `false` |
| `camera`, `lighting` | Their presets |
| `background` | A colour, or `transparent` |
| `animation` | Name of a [ready-made animation](movement.html) |

Colours are written as `#rrggbb` or `#rgb`. Names such as `red` are not known.

## Properties and methods

| Name | Does |
|---|---|
| `config` | Takes a configuration, in part or whole. Reads as the complete one on show, and as `undefined` until the record comes near the screen. Keep your own object and change that one |
| `ready` | Promise for the moment when the record and its images are on screen. A change of the configuration makes a new one. It fails when nothing can be shown, and waits as long as the record is far from the screen |
| `play()`, `pause()`, `playing` | The animation |
| `currentTime` | Current time in seconds, from the start of the animation; can be set. It begins again with every round of a loop |
| `turnTo(yaw, pitch, zoom)` | Turns the product at once, counted from its configured view: degrees, `pitch` up to 70 either way, `zoom` from 0.5 to 6. What you leave out goes back to the configured view |
| `partsAt(x, y)` | What lies under a point of the page, from front to back |
| `toBlob(options)` | A [picture](export.html), up to 16384 pixels on a side |
| `sequence(options)` | The pictures of the animation, one after the other |

```ts
record.addEventListener('click', (event) => {
  const [hit] = record.partsAt(event.clientX, event.clientY);
  if (hit?.part === 'print') console.log(hit.slot, hit.record, hit.x, hit.y);
});
```

`part` is `print`, `vinyl`, `sticker` or `board`. `x` and `y` are millimetres from the centre of the face; for labels and inner sleeves `record` tells which record they belong to, counted from 0. Vinyl also has a `side`, and `sticker` is the place of a sticker in the list.

A `click` also comes at the end of a drag. To tell the two apart, remember `clientX` and `clientY` of the `pointerdown` before it.

## Events

| Event | `detail` | When |
|---|---|---|
| `grooveframe:ready` | `config` | Everything is on screen |
| `grooveframe:notes` | `issues`, each with `path` and `message`; `notes`, each with `kind` and `message` | Settings were repaired, or an image could not be shown. The record still appears |
| `grooveframe:error` | `error` | Nothing can be shown. The picture inside the element stays |
| `grooveframe:play`, `grooveframe:pause` | | The animation started or stopped, also by itself |
| `grooveframe:view` | `yaw`, `pitch`, `zoom` | The visitor turned or zoomed the product. Counted from the configured view, as for `turnTo`, which sends none |

All of them bubble, so one listener on the page hears every record.

## Styles

```css
groove-frame {
  aspect-ratio: 3 / 2;
  --grooveframe-focus: #0a58ca;
  --grooveframe-control-color: #fff;
  --grooveframe-control-background: rgb(0 0 0 / 0.7);
}
groove-frame::part(button) { border-radius: 4px; }
```

The parts are `stage`, `controls` and `button`.

## Translate the buttons

The interface speaks English until you replace its words:

```ts
import { GrooveframeElement } from '@grooveframe/viewer'; // or from '…/v1/grooveframe.js'

Object.assign(GrooveframeElement.labels, {
  name: 'Schallplatte mit Hülle',
  hint: 'Mit den Pfeiltasten drehen, mit Plus und Minus zoomen.',
  play: 'Abspielen',
  pause: 'Anhalten',
  left: 'Nach links',
  right: 'Nach rechts',
  up: 'Nach oben neigen',
  down: 'Nach unten neigen',
  closer: 'Vergrößern',
  farther: 'Verkleinern',
  reset: 'Zurücksetzen',
});
```
