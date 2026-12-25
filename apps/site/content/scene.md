## Vinyl

A record has a pattern and up to four colours. `opacity` is the amount of pigment: 1 is solid, 0.35 a tinted window, 0 clear glass.

```json
{ "records": [{ "pattern": "marble", "colors": [{ "color": "#27494d" }, { "color": "#ece4d3" }], "amount": 0.5 }] }
```

| Pattern | Looks like |
|---|---|
| `solid` | One colour, black by default |
| `marble` | Thin folded sheets of the other colours, drawn through the first |
| `splatter` | Drops that run into smears near the label |
| `swirl` | Bands that wind outwards and melt into each other |
| `segments` | Two to four sectors with a faint bleed between them |
| `core` | One colour around the label, another outside |
| `picture` | Artwork inside the record, from `discA` and `discB` |

::gallery patterns

`seed` decides everything that differs from copy to copy. The same number always gives the same record, on every computer.

Sizes are 7, 10 and 12 inches. `weight: "heavy"` makes a 180 g record; `largeHole` gives a seven-inch the hole of a jukebox single.

## Package

`packaging.type` is `sleeve`, `gatefold`, `box` or `none`. The finishes differ in how they answer light: `uncoated` and `matte` stay dull, `satin` and `gloss` mirror the lamps, `textured` and `linen` have a relief.

::gallery finishes

The inner sleeve is `die-cut`, with a hole over the label, `plain` or `none`.

## Shrink-wrap

```json
{ "film": { "enabled": true, "tension": 0.6, "gloss": 0.9 } }
```

Low tension gathers more folds, high tension draws the film smooth. While it is closed nothing can come out. `opened` cuts it along the mouth of the sleeve; from 0.3 the record can leave.

## Stickers

Up to twelve, on the film or on the board, in the order in which they were stuck on. Places are in millimetres from the centre of the cover.

```json
{
  "stickers": [
    { "text": "Limited to 500\non red vinyl", "x": -104, "y": 108, "width": 58, "color": "#f0b06c", "rotation": 8 },
    { "src": "badge.png", "shape": "die-cut", "material": "holographic", "surface": "back" }
  ]
}
```

The studio is the easiest place to position them: they can be dragged on the product.

## Light and background

Five sets of lights: `studio`, `window`, `overhead`, `rim`, `gallery`. With `custom` you place up to eight softboxes of your own. `exposure` counts in stops, as on a camera. `rotation` turns all lights around the product: from the side they show its relief, and from behind they leave its front dark.

::gallery lights

```json
{
  "lighting": { "preset": "window", "exposure": 0.3 },
  "background": { "transparent": true, "ground": "floor", "shadow": 0.8 }
}
```

A transparent background keeps the shadow, so the record stands on the page itself. Towards the edge of the picture the shadow fades out, so that nobody sees where the picture ends. One limit: a picture stores a single opacity for each pixel, so clear coloured vinyl cannot tint what the page shows behind it. Give the scene a background colour where that matters.

## View

Ten presets place the camera and the parts: `front`, `three-quarter`, `rear`, `spine`, `groove-macro`, `open-gatefold`, `partly-out`, `record-out`, `floating`, `exploded`. Everything under `pose` changes a single value on top. Positive `yaw` turns the front to the right and shows the spine, positive `pitch` tips the top towards the viewer, and `spin` runs counter-clockwise, so a record that plays has a negative one.

::gallery views

```json
{ "camera": { "preset": "partly-out" }, "pose": { "yaw": -20, "record": 0.5 } }
```

Impossible poses are corrected: a record does not pass through closed film, and a box opens before anything leaves it. When a pose had to be corrected, `grooveframe:notes` says so.
