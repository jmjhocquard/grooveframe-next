## Printed faces

Every face takes one image. Leave one out and the face shows its plain colour. These are the sizes to draw for, in millimetres. They are measured on the objects that are drawn.

::faces

::sizes

The depth of the spine follows from what is inside the sleeve. The table gives it for one record; two make the spine of a single sleeve about 6 mm deep. Setting `packaging.spine` fixes it. The top and bottom of a box are 9 mm larger than a sleeve in both directions.

For print, artwork usually has 3 mm more on every side. Grooveframe shows the trimmed product, so use images without that bleed, or set `zoom` slightly above 1. The studio draws bleed, margin, hole and spine over the picture while you crop.

## Images

PNG, JPEG, WebP, AVIF, GIF and SVG work. The kind is read from the content of the file, not from its name.

- 2000 pixels for a cover are enough for a record that fills a screen. For large pictures and close views take 4000.
- Files can be up to 80 MB and 120 million pixels. Larger images are scaled down to what the graphics card can hold.
- An SVG is turned into pixels once, about nine million of them: 3072 by 3072 for a cover. It cannot load further files.
- Images from another address need its permission, see [Hosting and security](hosting.html).

## Cropping

```json
{
  "artwork": {
    "front": { "src": "cover.jpg", "fit": "cover", "zoom": 1.05, "x": 0.02, "y": 0, "rotation": 0 },
    "spine": { "src": "spine.png", "fit": "fill" }
  }
}
```

`fit` works as in CSS: `cover` fills the face and cuts what does not fit, `contain` shows the whole image on `background`, `fill` distorts it. `x` and `y` shift the image by a share of the face, to the right and upwards.

## Albums with several records

`labelA`, `labelB`, the inner sleeve and the picture disc serve every record. A record that differs brings its own:

```json
{
  "packaging": { "type": "gatefold" },
  "artwork": {
    "front": { "src": "cover.jpg" },
    "labelA": { "src": "side-a.svg" },
    "labelB": { "src": "side-b.svg" }
  },
  "records": [
    {},
    { "artwork": { "labelA": { "src": "side-c.svg" }, "labelB": { "src": "side-d.svg" } } }
  ],
  "pose": { "record": 1, "only": 1 }
}
```

`pose.only` takes one record out alone, here the second: records are counted from 0 everywhere.

## Foil, varnish and embossing

Three more images change the surface of the front cover instead of its colour. Light areas count, dark areas do not:

```json
{
  "packaging": {
    "finish": "matte",
    "foil": "lines.svg",
    "foilColor": "#d8b468",
    "spotGloss": "title.svg",
    "emboss": "lines.svg",
    "embossDepth": -0.12
  }
}
```

They are cropped together with the front, so draw them at the same size as the cover.
