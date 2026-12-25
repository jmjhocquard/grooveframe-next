# Design

Everything here was designed from scratch. It starts from the physics of the objects, reference photographs and current
documentation. Where several ways were possible, competing versions were built and compared; the choices and their
reasons are below, with the date of the decision. Names such as `captures/film-k3` are the records of measurements. They
are too large for the repository; the tools that make them are in `tools` and `blender`.

## Goal

A realistic vinyl record and packaging renderer for the web, a studio to configure it, and a small embed that shows a
configured record on any site from artwork URLs and a compact JSON configuration.

**Not goals:** a general 3D editor, a hosted service, or native CMS plugins (examples only, unless one is built and
tested). **It fails if** the film looks frosted, or if embedding a record requires the studio's code.

## What makes these objects look real

| Object | Physical cause | Consequence for the renderer |
|---|---|---|
| Film | A clear sheet about 15 to 25 µm thick reflects about 4 % per surface and absorbs almost nothing | It is visible only where a slope mirrors a bright source. Slopes need sub-millimetre detail, and sources need sharp edges |
| Grooves | Walls slope steeply across the radius and hardly at all along the groove | Light spreads along the radius and stays narrow along the tangent, giving streaks that point at the light |
| Printed board | Ink on coated paper: diffuse colour under a thin coat | The print must keep its colour; gloss is a separate layer |
| Softboxes | Rectangles at a finite distance | Reflections have straight edges, and shift across a flat surface |

Two ideas follow, and the engine is built on them.

**1. An analytic studio.** The lights are rectangles in space, not a blurred picture of a room. For any point, reflected
direction and spread of slopes, the shader computes how much of each rectangle is seen, with edges softened by exactly
that spread. Every material uses the same function, so glints stay sharp at any resolution and a softbox moved in the
studio moves in every reflection. An optional environment image adds the surroundings.

**2. Slopes with their spread.** Creases, grooves, paper grain and embossing are described by a mean slope and the
variance around it inside a pixel. Detail too small to see becomes roughness instead of flicker, which prevents moiré
in the grooves and crawling glints in the film.

## Choices made by prototype

| Question | Candidates | Judged by |
|---|---|---|
| Film relief: **C**, see below | **A** seeded creases drawn as analytic slope profiles. **B** thin-sheet simulation of a shrinking film, baked to slopes. **C** a coarse stress solution that sets the direction, density and height of synthesised wrinkles | Criteria F1 to F9, reference photographs, a Cycles render, load time and download size |
| Film light: **A**, see below | **A** analytic rectangles. **B** prefiltered environment map | Glint sharpness, F1, F6, F8, frame time |
| Groove highlight: **A**, see below | **A** sum over the slopes of a real groove profile. **B** the stock anisotropic material | Cycles render of modelled grooves, moiré in motion, frame time |
| High-quality stills: **A**, without a comparison, as it was good enough | **A** accumulation of jittered frames with the same shaders. **B** `three-gpu-pathtracer` | Whether custom film and grooves survive, time per still, download size |
| Schema in the embed: **C**, see below | **A** Zod. **B** its smaller build. **C** a validator of our own | Bytes added, quality of error messages |

### Film relief: C, 2026-12-24

All three were rendered with the same shader and lights on the host GPU. The bake-off pages were removed once the engine replaced them.

| Candidate | Seen | Cost |
|---|---|---|
| A, drawn creases | Long, sharp folds look right, but strokes ignore each other: they cross like scratches | Nothing to download |
| B, simulated sheet | Good face-on. The size of its wrinkles is set by the grid, so it looks like hammered metal at an angle | 10 to 17 s per cover at a 0.65 mm grid, offline; several times that to go finer, and a download |
| **C, pleats grown along the excess** | Pleats share a direction, keep their distance, converge on the corners and never cross | Nothing to download; about 50 ms |

C computes where a wrap has film left over (sealed edges, corners, open mouth) and in which direction it buckles, then
grows evenly spaced pleats along that field. Folds merge but never cross. A first version gave pleats flat sides; that was
wrong. A flank flattens out continuously away from its crest, so every slope occurs on it and some part of each fold
always mirrors a light.

Film light is settled too: the analytic rectangles keep every glint sharp. The lights must also be placed for it. A
turning sleeve mirrors a level band of the room. Folds that run up a cover tilt only sideways, so they see nothing above
that band: the two main lights are therefore tall and narrow and reach down into it. Everything else in the band is dim, so
the print keeps its colour. Two weaker lights behind the product appear only in covers at a glancing angle.

Measured on the engine (25 December, after the folds were redrawn): the centre of the cover changes by at most 2.3 % (F1, limit 3 %), at least two
edges and two corners show glints for each of four seeds (F2), left and right glint coverage has a ratio of 1.28 at 16° and
1.43 at 35° (F3, 0.5 to 2), the widest clipped reflection is 3.0 % of a cover (F6, limit a quarter), and two seeds share
5.7 % of their glints (F7). False change during a slow turn is 0.39 to 0.44 of the real change (F8, limit one half).

F2 failed until it was worked out which light a fold can mirror. Seen face-on, a fold beside the mouth must tilt by at least
0.33 and lean 14 to 20° for either main light to reach it along the whole run; the folds were flatter and leaned 7°.

Two causes of an artificial look were found this way. Value noise has its slopes along the grid, so a mirrored light broke
into a pebbled, leathery pattern; slopes now come from gradient noise. And a bright room behind the camera veiled dark
covers, so that side of the room is draped in black, as in a photographer's studio.

Folds are drawn as ribbons along a path of points. Corner folds wander and end in a hub a few millimetres wide; folds along
an edge stay side by side. Two reviewers who did not know which was which chose this split.

Three causes made the folds look like grass or icicles, and two reviewers refused them for it (25 December). Beside
photographs of wrapped records, real strokes are half a millimetre wide and white; ours were two to three times as wide and
grey. The flanks are now narrower. A pressed fold is about three sheets thick, so it mirrors a light more strongly than flat
film: `mirrorStrength` counts its faces. And inside a broad reflection a fold only adds light, as the coated board under it
goes on mirroring; before, its whole body stood out as a petal. False change during a turn fell from 0.43-0.48 to
0.39-0.44 of the real change.

Averaged pictures spread their samples over a tent a little wider than a pixel (`spread` in `host.ts`). With samples inside
the pixel alone, thin slanted glints broke into rows of beads. Finer relief and a limit on brightness did not cure that.

**Reviews.** The first three gave 3 to 5 out of 10. The fourth named clear shrink film in
all eight pictures, so F9 is met, with the reservation that its reviewer could know the subject. It scored the film 3.5 to 7.

### Grooves: a sum over slopes, 2026-12-24

The shader sums the light over eight slopes that a groove really has (land, five on the curved parts, two walls), with
walls hiding each other, and switches to the explicit profile when a pixel is smaller than the pitch. Under the same lights
the stock anisotropic material stayed flat grey. Compared with modelled grooves in Cycles, the streaks
lie in the same directions with nearly the same width, and without music reach 86 % of the brightness
(`blender/COMPARISON.md`). Light that meets both walls of a groove is one more lookup, because two walls at a right angle act
as one mirror.

### Clear vinyl: a picture of the scene behind it, 2026-12-24

Earlier versions lit the light that grooves scatter as if it were white paper seen from the front, so clear discs looked painted.
Rays traced through a slab with grooves in both faces (`prototypes/clear/trace.ts`) show what really happens. With grooves over
two thirds of the surface, about a third of the light goes straight on, two fifths leaves turned by up to 28°, always along the radius, and the
rest comes back to the front.

| Candidate | Smear beside the label (Cycles 0.90) | Cost |
|---|---|---|
| A, all light goes straight on | 1.02: print stays sharp everywhere | None |
| **B, the scene behind is drawn first at half size and read along the radius** | 0.95: sharp above and below the label, smeared beside it, as in the reference | One more drawing of the scene per clear record, only when one is out |

B is used. `opacity` in the configuration is the amount of pigment: a little dyes the compound, much of it also scatters light.

### Studio: the package laid flat is the navigation, 2026-12-24

Three static mock-ups around the same rendered record (`prototypes/studio`, `?v=a`, `b`, `c`), each on a desktop and a phone. An independent
reviewer ranked them without knowing whose idea each was.

| Candidate | Score | Reviewer's reason |
|---|---|---|
| A, a job ticket on cream paper beside the stage | 5.5 | The largest product and the clearest list, but the look is a current cliche, tinted chrome sits badly beside colour work, and eleven surfaces become a long list |
| **B, the parts of the package laid flat, on neutral grey** | 7.5 | The back cover is visible at once; the best surround for judging colour. The map was incomplete, and the two columns too wide |
| C, a console under the stage with colour wells | 7 | Distinctive and legible, but the smallest product, and saturated colour competes with it |

B is built, with what the reviewer asked for: every printed face is a named target of its own; map and controls share one narrow column;
cropping happens flat on the stage; stickers are a numbered list; every record has its disc. From C come named colours whose
fill shows the pigment, ruled scales and a dock under the stage, for motion only. From A come units on every value and the full list of areas.

### Schema: our own validator, 2026-12-24

Zod 4.6.7 adds 23,735 bytes gzipped to an embed and its smaller build 5,383. Our own never throws: it repairs each value,
reports the path and the reason, and also yields the types, the defaults and the JSON Schema.

### Soft shadows

Boards, sleeves and records are flat, so each is a rectangle or a disc that blocks part of a light. The share it blocks is
computed with the same blurred-edge mathematics as the reflections. Shadows need no shadow map and carry no noise.

### One graphics context per page

Browsers allow only a few WebGL contexts, and each would compile the shaders again. All viewers on a page draw in one shared
context and copy the picture to their own canvas. At rest, jittered frames are averaged into a finer picture. The buffers for
that have one owner at a time, exports first, and a view waits until its last frame is finished before it asks for another.
A slow device stops after six averaged frames.

While something moves, the element watches the time between pictures (`packages/viewer/src/pace.ts`). A device that cannot keep up gets
fewer pixels, down to half the width and height, or a third where it draws without a graphics processor. If fewer pixels do not help, the
system itself limits the rate, for example to save power, and all of them come back.

### Animation and its export, 2026-12-24

An animation is data: clips that move parts of the pose, evaluated by a pure function of time. `createAnimation` builds thirteen
ready-made ones from the scene they are for, so an opening starts from the way the record is packed. The framing holds the
whole movement.

An export draws every picture at its exact moment and averages it like a still. It takes as long as it takes and drops
nothing. `sequence()` gives the pictures one by one; `@grooveframe/export` writes them to a file and is loaded only by pages that
export.

| Choice | Reason |
|---|---|
| Mediabunny 1.66 (MPL-2.0) on WebCodecs | Maintained; writes MP4 and WebM, with transparency in WebM |
| `client-zip` 2.6 (MIT) for numbered pictures | Small; the pictures are compressed already |
| MediaRecorder rejected | It records in real time, so a slow machine loses pictures |
| GIF left out | 256 colours band the soft studio gradients |
| A clear error instead of another format | A shop that asked for MP4 must not receive something else unnoticed |

A loop leaves out the picture that would repeat its first; a single run ends on its last pose. Motion blur is optional and
off by default, because turntable pictures have to be sharp.

### GLB: evaluated, not offered in version 1, 2026-12-24

`prototypes/glb` swaps the shaders for the standard glTF material, writes a file with three's exporter, reads it back and draws it
beside the engine (`captures/glb-splatter/both.png`). Two presets gave 41,000 triangles in 3.3 and 8.2 MB, most of it artwork.
Shape and print arrive. These do not, because glTF has no place for them:

- the film, whose folds and reflections are computed from a relief texture and the studio lights
- groove reflections, pressing patterns, finishes, foil and wear
- die-cut stickers, which arrive as their bounding rectangle, and all soft shadows

Baking could bring back part of this, but only for one light and at several times the size. A file that looks like a lesser product
would harm the shops it is meant for, so there is no GLB button. Pictures, films and picture sequences cover the same uses, except
augmented reality.

## Decided from measurement or documentation

| Choice | Reason |
|---|---|
| three.js 0.188 with its WebGL 2 renderer | Independently chosen: maintained, MIT, and it supplies scene graph, loading, context handling and glTF export. A minimal scene bundles to 135 KB gzipped, against 229 KB for the WebGPU renderer, which also falls back to WebGL 2. This scene needs no compute shaders, so WebGPU would cost every embed 94 KB for no visible gain |
| Own GLSL for every visible material | The analytic studio replaces the library's lights, so the stock materials do not apply |
| TypeScript 7 strict, pnpm workspace | Current release; plain `tsc` emits the declarations |
| Biome | `typescript-eslint` 8.77 requires TypeScript below 6.1 |
| Native custom element | One element with little template does not justify a dependency |
| React 19 and Vite 8, studio only | Panels and form state; the document and its undo history are plain immutable values. The studio drives the engine through its public API, so React Three Fiber is not needed |
| Vitest, Playwright, axe-core | Unit, browser and accessibility checks |

The studio stores projects with `idb`. The site is plain HTML, written by one script with `marked`, so that a page of the guide loads
nothing but its text. KTX2 and Meshopt do not apply, because geometry and patterns are generated at load.

## Packages

| Package | Holds | May depend on |
|---|---|---|
| `@grooveframe/core` | Versioned configuration, units, seeded random, parametric geometry as plain arrays, timelines | nothing that renders |
| `@grooveframe/renderer` | Studio light model, materials, film, cameras, asset loading, stills and animation frames | core, three |
| `@grooveframe/viewer` | `<groove-frame>` element, programmatic API, stand-alone files, iframe page | core, renderer |
| `@grooveframe/export` | Video files and numbered pictures of an animation | core, renderer (types only), Mediabunny, client-zip |
| `@grooveframe/react` | Thin typed wrapper around the element | viewer |
| `@grooveframe/presets` | Configurations and original demo artwork | core |
| `apps/studio`, `apps/site` | The studio; the public site with guide and reference | the packages |
| `prototypes`, `blender` | Bake-offs with their captures; reference scenes and scripts | not shipped |

Rules: core never imports three or the DOM; React appears only in `react` and `studio`; lengths are millimetres; every
random choice comes from a seed stored in the configuration.

## Geometry conventions

One unit is one millimetre. The front cover faces +Z, up is +Y, the spine is at −X and the mouth at +X. Each packaging
type is a template that declares its panels, print surfaces, pockets, moving joints and the outer envelope the film
wraps. A sticker names its host surface (board or film) and a position on it in millimetres.

## Blender's role

Blender 5.3.1 is an independent check, not a source of runtime assets. Reproducible scripts build the same objects at
full geometric detail (modelled grooves, a simulated film corner) and render them in Cycles under the same light layout.
It runs in the background and needs no port.

## Limits of the evidence

- **Pictures** are judged in Chrome on a real graphics card. The browser tests draw in software, so they say nothing about speed,
  and every capture records the name of its renderer.
- **Browsers:** Playwright's Firefox and WebKit are builds of those engines, not Firefox and Safari on their own devices.
