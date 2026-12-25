# Studio

A workspace for one record at a time. The way to anything is a picture of the package, taken apart and laid flat.
How this was chosen: `DESIGN.md`.

## Layout

- **Bar**, across the window: the mark of the studio, with its name where there is room, Projects, the title of the open project, undo and redo; at its end the areas that are no part of the
  package: Light, View, Motion, Export. Export has an outline, because it is what the work is for.
- **Welcome**: one line under the bar at the first visit. It says that the record is an example and offers a project of one's own. Once
  closed, or once the browser holds a project from an earlier visit, it does not come back.
- **Stage**: fills the window beside the column, in the backdrop colour of the scene. Drag turns and the wheel zooms, as visitors will
  experience it. A click on the product selects the part under the pointer (`partsAt` of the element). Nothing lies on the product: what
  belongs to the stage is in a bar below it. "Look at" switches between the selected part and the whole scene, and buttons turn, tilt and zoom, a
  sleeve with an arrow round it, so that they are not taken for undo and redo. Where the bar is narrow, one button brings them up. After
  turning by hand, "Turn back" and, where the scene itself is shown, "Keep this view" stand there too.
- **Frame**: under Export, Picture and Video, the element on the stage has the exact proportions of the file, with a line round it and a dark
  surrounding. The element fits its view to its own shape in the same way as a saved picture does, so the frame is not a guess: it shows the
  picture, transparency included. A browser test compares both for every shape. A video starts from the view of the scene, whatever was turned by hand, so
  the stage shows that view and cannot be turned then.
- **Map**, at the top of the column: back, spine and front as one unfolded sheet with their artwork, the inside panels of a gatefold in the same
  row, inner sleeves, one disc for each record with its two labels, package, shrink-wrap, stickers. Everything has a visible name.
  A face without an image has a dashed edge and a plus in an ink that is legible on its material. The number of stickers and whether there is
  shrink-wrap can be seen without opening them; a single sticker marks the stickers as selected. It is a real list of buttons, so it works without seeing the
  picture. In a low window it is drawn smaller, to leave the settings their height. In Light, View, Motion and Export it is one row of small
  pictures, whose names show under the pointer and are read by screen readers.
- **Settings**, under the map: those of the selected part, and nothing else. A printed face shows its artwork first. Every value can be typed,
  dragged on a ruled scale and moved with arrow keys, and shows its unit. Where a value can go both ways, the bar of its scale grows from
  the place that changes nothing, which has a longer line. A value that is worked out says "Auto"; typing that word, or nothing, goes back to
  it. A value that differs from what the project started with has an arrow in the margin, which resets it. An example is therefore unmarked until
  something in it is changed. A view or a movement that this package cannot show is dimmed and says what it needs.
- **Package**: the kinds that open have a switch, "Show it open". It changes the view and not the scene. Choosing a gatefold turns it on, because a closed
  one looks like a sleeve.
- **Selected sticker**: outlined on the stage, with a round handle on a stem that turns it and another one that moves it; the sticker itself can be
  dragged too. The outline is worked out from places that `partsAt` reports for the face, and hides when the face is not in view. Arrow keys, comma and
  full stop do the same.
- **Proof**: cropping lays the surface flat on the stage, at true proportions, with its edges and folds. Pointer, keys and typed
  values move, scale and turn the image; the settings show these values first. The handle that turns stands on a stem outside the surface, where the
  top of the image points to, so it is in reach however large the image is. Done keeps the placing. Cancel, or Escape, brings back the one from when cropping began, as
  one step that can be undone. Guides show the 3 mm of bleed, a margin of 5 mm, the hole and the side of the spine or fold, and say
  whether the image fills the bleed. The buttons and the words stand below the surface, so that no handle is ever covered.
- **Dock**: a timeline under the stage while Motion is open; with Export, only the playhead, because it chooses the moment of a picture. The
  clips can be folded away, and on a phone they are at first. While
  they are open there the stage is lower, so that some of the settings stay in view.
- On an upright tablet the stage has the whole width, with map and settings side by side under it. In Light, View, Motion and Export the
  map is one line, and the settings have two columns below it.
- On a phone the stage takes the upper part, the areas are a fixed row of four buttons, the pictures of the map become one scrolling strip with Package, Inner,
  Shrink-wrap and Stickers standing still below it, and the settings scroll below.
- In a low window the map scrolls together with the settings, while bar, stage and timeline stand still. At 400 % zoom the page scrolls as a
  whole and only the picture on the stage stays in view, while the bar below it scrolls away; cropping then takes the whole window.

Neutral greys only, so that the interface never tints the judgement of colour: white marks what is selected, and the only colours are those of the
record. Schibsted Grotesk, under the Open Font License and served with the page. Buttons, fields and scales are 44 pixels high where a finger is used; switches, colour wells
and reset marks are smaller and stand 36 pixels apart.

## Where every requirement lives

"Setting" names the part of the configuration (`packages/core/src/config.ts`). Everything in the schema has a place here.

| Requirement | Part or area | Setting or action |
|---|---|---|
| Record size, kind of package, spine, board thickness and colours, handling marks, seed | Sleeve | `size`, `packaging`, `seed` |
| Finish; spot varnish, foil and embossing with their images | Sleeve | `packaging.finish`, `spotGloss`, `foil`, `foilColor`, `emboss`, `embossDepth` |
| Inner sleeves: none, plain, die-cut, colour | Sleeve | `inner` |
| Artwork import: file dialog, drop on a slot or on the product, paste, public address | Each printed face | `artwork.*.src` |
| Independent slots, eleven of them; those the package lacks are listed as kept but not shown | Each printed face | `artwork` |
| Artwork of its own for the inner sleeve, labels and picture disc of each record; the rest follows the shared artwork | Each face of a record, "Shown on" | `records.*.artwork` |
| Cropping: move, scale, turn, fit, colour where the image ends; reset of one slot; swap and copy between slots | Each printed face, on the proof | `fit`, `zoom`, `x`, `y`, `rotation`, `background` |
| Vinyl: pattern, one to four colours, pigment, scale, amount, weight, hole, tracks, label paper; up to four records, their order | Record | `records` |
| Shrink-wrap: on, tension, gloss, cut open | Shrink-wrap | `film` |
| Stickers: add and duplicate (each in a free place), remove, order; shape, kind of paper, side, on shrink-wrap or board, place, size, turn, text, colours, border, thickness, lift | Stickers; on the product they are dragged, turned by a handle or moved with the arrow keys | `stickers` |
| Lights: preset, own softboxes, room, exposure, rotation, reflections | Light | `lighting` |
| Background, transparency, floor or wall, shadow | Light | `background` |
| Camera: ten points of view, angle of view, turn, tilt, zoom, shift | View | `camera`, `pose` |
| Record extraction, inner sleeve, opening of a gatefold or box, exploded view; which record comes out | View | `pose.record`, `inner`, `only`, `open`, `explode` |
| Ready-made animations; clips on a timeline: add, drag, trim, ease, remove; duration, loop, playhead | Motion | `animation` |
| Pictures, videos, numbered pictures | Export: Picture, Video | `@grooveframe/export` |
| Configuration: copy, save; embed code for the element, a script tag and an iframe | Export: Website; the project itself under Project file | `compactConfig` |
| Preset library, new, open, save as file, import of a project or configuration, recent projects, rename, delete | Projects, a sheet behind the button of that name | `library`, `project` |
| Undo, redo | Always in reach, and by keyboard | `history` |
| Reset: one value, one part, everything | Arrow beside a value, foot of its settings, Projects | what the project started with, or the default of the schema for what was added since. Clips and images are left alone |
| Desktop, tablet, phone; keyboard; screen readers; reduced motion | Everywhere | |

## Structure

| Part | Holds |
|---|---|
| `project` | The document: a configuration in full, a title, and the images it uses. Pure functions, tested without a browser |
| `history` | Undo and redo. Changes of the same value within one gesture are one step |
| `start` | What a project started with, stored beside it, and which values differ from that |
| `locks` | One window for each project, by the browser's own locks. A second window opens another project, and images are only cleaned up while no other window is open |
| `library` | Projects and images in IndexedDB. An image is stored once, under the hash of its content, as bytes: WebKit refuses to store a `Blob` in a temporary profile, which is what the tests use and probably private windows too |
| `stage` | The `<groove-frame>` element, driven only through its public interface, and the bar below it |
| `held`, `plane` | The outline and the handles of the selected sticker; where a face lies on the screen, from millimetres to pixels and back |
| `bar` | The bar with projects, areas and the welcome |
| `map` | The package laid flat |
| `flat`, `proof` | A surface drawn flat, small in the map and large for cropping, with the placing that the engine uses |
| `timeline` | The dock with playhead and clips |
| `panels` | The settings of each part, built from the controls in `controls` |

The pictures on the choices of light and view are those of the guide (`apps/site/pictures/guide`), so the build of the studio needs that folder.

Nothing takes the place of a project that could not be stored without a question first. An image at a public address stays there; one written into an
opened configuration as `data:` becomes an image of the project.

The document names an image `asset:<hash>`. The stage gets `blob:` addresses, a saved file gets `data:` addresses,
and code for a web page gets the public folder that the user enters. A configuration therefore never holds an address that dies with the page.

Changing the type of package changes only `packaging.type`. Artwork and stickers of surfaces that the new type lacks stay in the
document, and the map lists them as kept but not shown.

## Editing through the public element, measured

`prototypes/live` gives the element a new configuration in every frame, as a slider does, at 1200 by 900 on a Radeon RX 9070 XT
(`captures/live-1`). Vinyl colour, finish, sticker position, artwork zoom, light and view: 17 ms a frame, so no delay. Film tension:
67 ms, spine depth: 100 ms, because the relief or the geometry is built again. The poster never flashed. The visitor's turn is kept
by the element. Not measured: other graphics cards, and the exchange of imported images.

## Export

Picture (PNG, JPEG, WebP, up to 8192 pixels, transparent if wanted), video (MP4 or WebM, whichever the browser can write),
numbered pictures, project file, configuration, embed code for the element and for an iframe.

Website asks where the record will be used, not in which form the code should be: on a page of one's own (the element), in a site builder or a shop (an
iframe), or in a program (the configuration alone). "Copy code" comes first. While something is missing it is off, and the line below it says what. Otherwise that line reminds of
the images, which have to be online too. The images
are saved together with the configuration in a ZIP, to be uploaded, and the folder they lie in goes into the code. The address of the viewer
is under Advanced, because the public one is right for most.

## Decisions

- English only in version 1. Every text of the interface sits beside the thing it names; a second language needs a table of
  texts, which can be added without changing the structure.
- React 19 for the panels and `idb` for storage. The document is one immutable value in a small store of our own (`store`), read
  through React's `useSyncExternalStore`; a state library would add nothing to that. Nothing of it reaches the packages.
- No account, no server, no analytics. Everything stays in the browser.
