Grooveframe draws objects at their real size, in millimetres, under lamps with a position and an area. A picture that would be wrong in a photograph should be wrong here too.

## Light

The lamps are softboxes: bright rectangles whose reflection is worked out for every pixel, not looked up in a blurred panorama. A glossy sleeve therefore shows the shape of the lamp, and a rough one a soft patch in the same place. Sleeves and records are flat, so each blocks an exact share of a lamp; that gives soft shadows without noise.

## Grooves

A groove is finer than a pixel at any normal distance. What you see of a record is the light that thousands of groove walls send to you, so the engine computes the average of both walls for each pixel, along the direction in which the groove runs there. That makes the bright wedges which stay in place while the record turns. Close up, single grooves appear, with the music as a slight movement of their walls.

## Clear and coloured vinyl

Colours mix as pigments do. Light passes through the body twice, is tinted on the way, and picks up what lies behind: the label, the sleeve, the floor.

## Shrink-wrap

The film is a second skin with a relief. Folds run along paths that start in the corners and along the weld. They bend reflections, while the print under the film stays where it is, as under real film.

## Print

Ink lies on board. Without varnish it sinks into the fibre and loses its deepest blacks. Foil is metal with its own reflection, spot varnish a smooth coat, embossing a relief that catches the light on one side.

## How we know

Each material was compared with photographs of real records and with reference scenes in Blender, rendered with the path tracer Cycles under the same lamps. The scenes and scripts are in [the folder blender]({repository}/tree/v{version}/blender), the reviews with their criticism in [docs/reviews]({repository}/tree/v{version}/docs/reviews).

It is still an approximation. Light bounces between parts are simplified, the film does not cast coloured light, and lacquer has no scratches unless you count `wear`.
