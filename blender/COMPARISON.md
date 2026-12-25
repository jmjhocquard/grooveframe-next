# Web renderer against Cycles

Status: 2026-12-24. Cycles references of modelled grooves, printed board, sticker and simulated film, compared with web
captures of the same views under the `studio` lights. How to run everything is in `README.md`.

All numbers are linear light, where a white print is about 0.92. "Ratio" is web divided by Cycles. Pictures are named by
their file in `captures/blender-compare/` (git-ignored, Cycles left, web right); `sheet.jpg` there shows the main ones. The
web captures are of commit 27e62d8 with no uncommitted changes to the engine. Two are not: `sticker-low` was taken later,
while a fix for the sinking stickers was being written, and `sticker-bow.jpg` was taken a few commits earlier.

## Since this comparison

Corrections 1 to 7 and 9 are made. The tables below still describe the web renderer **before** them (commit 27e62d8).

The cause that the trial could not find was in `facet` (`glsl/vinyl.ts`): it divided the variance of the slope by the square
of the wall's cosine. A numerical test shows that a change of slope `ds` turns a wall by `ds cos²` across the groove and
`cos` along it, so the variance has to be multiplied by `cos⁴` and `cos²`. Walls at 45° were blurred 8 and 4 times too much.
The sway of the groove now follows from the speed of the stylus, 3.5 cm/s at medium loudness, over that of the groove.

| Measure | Before | Now | Cycles |
|---|---|---|---|
| Tilted 35°, left and right peak, web without music | not measured | 0.216, 0.166 (0.226, 0.174 before correction 9) | 0.262, 0.203 (silent) |
| Tilted 35°, left and right peak | 0.070, 0.050 | 0.123, 0.090 | 0.155, 0.113 (music) |
| Turned 30°, streaks | 65°, 246°, 292° | 57°, 237°, 291°, 316° | 59°, 198°, 237°, 296° (music) |
| Facing, ratio by 30° sectors | 1.47 to 1.89 | 1.11 to 1.42 | 1 (music) |
| Macro, brightest 1 % | 0.063 | 0.146 | 0.255 (music) |
| Sticker, shadow at the side and below | 41 % at the side | 7 %, 20 % | 15 %, 20 % |
| Sticker, shadow half gone, side and below | 0.38 mm at the side | 0.09, 0.17 mm | 0.08, 0.08 mm |
| Sticker, cut edge over its face, side and below | 1.05 at the side | 1.59, 1.41 | 1.42, 1.28 |

What remains with music depends on loudness, which is invented on both sides.

**Correction 9, the flank of glossy reflections.** The suspicion was right, and there were three errors. The spread of slopes
was carried to the lamp from the mean slope, though the slopes that show the lamp may lie far from it. A blurred reflection
kept the lamp's fall-off at one point where it shows the average. And the mirror strength was taken for the mean slope: at a
silhouette that is 0.9, where the slopes that show a lamp mirror 0.04. `boxSpecular` now works all of it out for the slopes
that show the lamp. `renderer/test/reflection.test.ts` compares a copy of the formula with a simulation
at six angles; the shader itself is checked by the captures. The first two columns
leave out mirror strength:

| Error, in percent of the brightest reflection | Before | Lamp position and fall-off corrected | Final, with mirror strength |
|---|---|---|---|
| Gloss, slopes of 0.055 | 3 to 7 | 1 to 2 | below 4 |
| Satin, 0.22 | 6 to 31 | 4 to 10 | below 10 |
| Matte, 0.4 | 42 to 52 | 6 to 17 | below 18 |

| Gloss board, web over Cycles with Gaussian slopes | Before | Now |
|---|---|---|
| Brightest part, upper left | 0.74 to 0.82 | 0.92 to 0.94 |
| Middle left | 0.64 to 0.68 | 0.90 to 0.96 |
| Everywhere measured | 0.64 to 1.04 | 0.90 to 1.06 |

Flat film over the dark satin print is now brighter than the reference: 0.029, 0.046 and 0.068 against 0.026, 0.037 and
0.060. The reference has GGX slopes. For satin at 35° these return about a quarter less light than the Gaussian slopes of the
web, as an integral over single slopes shows. The earlier match came from two differences that cancelled. Which distribution
real satin lamination has needs a photograph, so the finish stays as it is.

The correction costs 6 to 14 % more time: at 1600 × 1600 on a Radeon RX 9070 XT, one frame takes 5.5 ms for a bare record
(4.9 before), 4.8 ms for a sleeve with film (4.6) and 5.9 ms for a foil print (5.1). One run each, 400 frames.

The two turned film views were rendered again after the camera learned to approach the surface in view. Correction 8 is open.

## Clear vinyl, 2026-12-24

`scripts/clear.py` models a colourless record, grooves in both faces, over a card that shines by itself. `node tools/clear.ts
<references> <web captures>` prints the first three rows. "Before" is commit 6ed11c2.

| Facing the camera, 105 to 135 mm | Cycles | Before | Now |
|---|---|---|---|
| Light let through, grooves over run-out | 0.81 | 0.59 | 0.82 |
| Light mirrored over light let through | 0.14 | 2.31 | 0.29 |
| Contrast of stripes, beside over above the label | 0.90 | 1.06 | 0.95 |

Over a black card the grooves mirror 0.276 on average when turned 30° (Cycles 0.272) and 0.173 when tilted 35° (0.174). The last two
figures come from a throw-away script. The card of the reference
shines evenly by itself; the web's is lit by the studio and shadowed. That changes the light let through and so the second row, by an
amount that was not measured. An earlier version of this table gave 0.22 there, from a variant that was not kept.

The spread of slopes for satin is now 0.11 and for gloss 0.009 in both renderers, because reviewers found satin almost matte and gloss
foggy. Under film, satin is now 0.77 of the reference from the front, and 1.04 and 1.13 at 35° to either side. The edge of the
lamp in a glossy board at 35° is 0.59 to 0.89 of the reference where it fades out, and within 8 % elsewhere. The tables further down were measured with the old
values. The sticker's shadow is 16.3 % deep at the side and 21.1 % below (Cycles 14.6 % and 20.1 %), half gone after
0.12 and 0.11 mm (0.08), and its cut edge 1.43 and 1.32 times as bright as its face (1.42 and 1.28).
With grain in the highlights the peaks of a tilted record are 0.124 and 0.093, and the brightest 1 % of the macro 0.190.

Later the same day the four lamps in front of the product got crisper edges (feather 0.045 and 0.06 for 0.14 and 0.2) and an evener face
(falloff 0.4 for 0.55 and 0.6), and gloss went to 0.004, again in both renderers. All references were rendered anew. Matte board is 4 to
9 % brighter in the engine, film over satin 0.77, 1.04 and 1.14 of Cycles, the sticker's shadow 16.5 % deep at the side and 21.0 % below
(Cycles 15.1 and 19.3 %); grooves and clear vinyl moved in step. New is the shadow on a floor, `scripts/shadow.py`: a sleeve takes
4.8 % of the light in view, in Cycles 4.0 % when black and 3.1 % when printed red.

## Result in short

- Where both sides model the same thing, they agree: outlines within 1 or 2 pixels of 800, white board within 3 to 9 %,
  flat film over a dark print within 10 %.
- **The groove highlight is the largest error.** Where groove walls mirror a softbox, the web shows a quarter to a half of
  the reference's light, and one kind of streak is missing. A trial patch removes most of the error.
- **Stickers on the board disappear** near the open side of a sleeve. That is a plain defect, not a matter of realism.
- The film comparison supports the film's optics. It cannot settle the shape of its folds, for the reasons given below.

## Scenes and settings

**Dye and music in clear records.** With `--dye`, light loses colour over every stretch it travels in the compound. With
`--modulation 3.5` clear records carry music, without which their highlights are far narrower than any real ones. Tilted by 35
degrees before black, between 105 and 135 mm from the spindle, mean light and brightest ten degrees:

| Record | Cycles | Engine |
|---|---|---|
| Black | 0.035, 0.129 | 0.033, 0.088 |
| Smoke (`#30343a`, 0.35) | 0.038, 0.135 | 0.038, 0.099 |
| Colourless | 0.168, 0.301 | 0.155, 0.343 |

The engine varies the loudness along the groove, the reference does not, which widens the engine's highlights. The part nearer the
label cannot be compared: the engine ends its music further out.

| Item | Reference | Known difference from the web scene |
|---|---|---|
| Lights | The seven `studio` softboxes as one-sided emitting rectangles, with the same soft edge and falloff, unseen by the camera. Scaled by a numerical integral of our own to `white` = 0.92 | None intended |
| Room | The same vertical gradient, black towards the camera | The drape also darkens diffuse light. In the web it affects reflections only |
| Camera | Target and distance from the engine's own `frame()`, in `views.json` | None |
| Grooves | Every groove modelled: V of 90°, 113 µm pitch, 76.5 µm wide, bottom and shoulders rounded to 6 µm, index 1.54. Closed rings, five equal tracks | The web varies pitch and width with loudness, and its tracks and run-out lie elsewhere |
| Music | None, or (`.music`) a lateral speed of 3.5 cm/s root mean square, applied to the walls' normals | The web derives its sway from a made-up loudness |
| Board | Closed rounded slab, coat of index 1.5 with the engine's slope spread, GGX | The web adds paper grain, a bowed open side and a raw inside |
| Film | Cloth simulation of one corner at a 0.45 mm cell, as a thin clear sheet of index 1.5 | Another layout of folds, by design |

Assumed, not documented: the 6 µm rounding, the 3.5 cm/s, the polish of the compound (slope spread 0.012). No denoiser and
no clamping were used. Web values come from captures at −3, 0 and +3 stops, so neither highlights nor blacks are read from
the ends of the 8-bit scale.

## Grooves

Rings from 88 to 140 mm, directions anticlockwise from +X. Height, then width at half height.

| View | Highlight | Cycles, silent | Cycles, music | Web |
|---|---|---|---|---|
| Facing | whole ring, mean | 0.0056 | 0.0056 | 0.0089 |
| Facing | brightest direction | 324°, 0.0098 | 159°, 0.0090 | 159°, 0.0145 |
| Turned 30° | land mirrors a softbox | 133°, 0.218, 61° | 133°, 0.217, 61° | 134°, 0.285, 59° |
| Turned 30° | streak | 58°, 0.028, 18° | 59°, 0.022, 23° | 65°, 0.014, 24° |
| Turned 30° | streak | 199°, 0.031, 11° | 198°, 0.024 | none found |
| Turned 30° | streak | 237°, 0.025, 17° | 237°, 0.020, 20° | 246°, 0.010, 15° |
| Turned 30° | streak | 292°, 0.051, 46° | 296°, 0.038, 53° | 292°, 0.022, 74° |
| Tilted 35° | walls mirror the left light | 47°, 0.262, 11° | 47°, 0.155, 19° | 46°, 0.070, 23° |
| Tilted 35° | walls mirror the right light | 133°, 0.203, 10° | 133°, 0.113, 18° | 134°, 0.050, 22° |
| Tilted 35° | peak over the darkest tenth | 23 | 14 | 5.4 |
| Macro | brightest 1 % | 0.263 | 0.255 | 0.063 |

**Matches:** direction of every main highlight within a few degrees, streaks that point at the lights, dark track gaps that
turn bright where the land mirrors a light, resolved grooves in close-up.

**Differs:**

1. **Walls are too dull and too spread out** (`record-tilt`, `record-tilt.music`, `groove-macro`, `groove-close`).
   `wall2` lets the slope of a wall vary by 0.08 to 0.16 across the radius. A cut wall is straight; music turns it about the
   record's axis and does not change its slope across the radius.
2. **Light that bounces off both walls is missing** (`record-yaw30`). Two walls at a right angle act as one mirror that
   contains the groove. With second reflections switched off in Cycles (`record-yaw30.once`, with them left, without right), the streak at 58° falls from 0.028 to 0.012, the one
   at 237° from 0.025 to 0.010, and the one at 292° is no longer found as a peak.
3. **The curved parts lean too much along the groove.** `along2` is applied to every slope alike. A slope `s` turned by music
   leans by `s` times the angle, so the flat bottom should hardly lean at all.
4. **Facing the camera, grooves are about 1.5 times too bright** (`record-front`). The sum gives the curved parts 0.34 of a
   groove, while the shader's own `profile()` gives them 0.24. How much is wrong depends on the assumed rounding: the
   reference's mean is 0.0042 at 3 µm, 0.0056 at 6 µm and 0.0073 at 9 µm. Only the disagreement between the two parts of the
   shader is certain.

**Differences caused by the scenes:** the wide unplayed ring around the web's label, the position of the gaps, and part of
the brighter land at 133° (the web leaves about 33 % land at medium loudness, the reference 28 %). The reference models only
the front half of the disc, so its lower rim looks slightly notched when tilted. The grain in
`groove-macro.music` is exaggerated: the reference turns normals in steps of one groove without moving the grooves.

### Trial of the corrections

Fixes for differences 1 to 4 were tried together in a copy of the engine, never in this repository. The patch is
`captures/blender-compare/groove-trial.patch`, its pictures are `trial-*.png`, and the formula for the missing bounce is under
"Corrections". The table was measured with exactly that patch.

| Measure | Web now | Trial | Cycles, silent / music |
|---|---|---|---|
| Facing, ratio by 30° sectors | 1.47 to 1.89 | 1.17 to 1.25 | 1 |
| Turned 30°, ratio by 30° sectors | 0.53 to 1.77 | 0.69 to 1.31 | 1 |
| Turned 30°, streaks | 65°, 246°, 292° | 57°, 199°, 237°, 291° | 58°, 199°, 237°, 292° |
| Tilted 35°, left peak | 0.070 | 0.117 | 0.262 / 0.155 |
| Macro, brightest 1 % | 0.063 | 0.161 | 0.263 / 0.255 |

The tilted peaks and the macro stay below even the reference with music, so something is still missing there. It was not
found.

A larger sway that follows the real groove speed (`along2` from 5 cm/s x loudness) was tried too. It lowered the tilted peak
to 0.079, so it is not recommended.

## Matte board

| View | Ratio over the face |
|---|---|
| `board-matte-front` | 1.03 to 1.04, even |
| `board-matte-yaw35` | 1.04 at the mouth to 1.09 at the spine |

Brightness, its slope across the board and the warm to cool shift all match. About 1 to 2 points come from the drape, which
darkens the reference's diffuse light (`.lit` renders without it: 1.01 to 1.03 and 1.03 to 1.07). The rest is small and
unexplained. No change is proposed.

## Gloss board

On a dark print (`board-gloss-yaw35`), the reflection has the right place and shape. How fast it fades depends on the assumed
distribution of slopes:

| Place | Ratio, GGX reference | Ratio, Gaussian reference |
|---|---|---|
| Brightest part, upper left | 0.91 to 1.03 | 0.74 to 0.82 |
| Middle left | 0.71 to 0.74 | 0.64 to 0.68 |
| Lower left and centre | 0.59 to 0.76 | 0.77 to 1.04 |

The web uses Gaussian slopes, so the second column is the fair test: it loses 20 to 35 % on the flank of the reflection.
A likely cause is that `boxSpecular` projects the spread to the lamp's plane to first order only; this was not tested. The
choice between GGX and Gaussian needs a photograph of a real glossy sleeve, not another render.

Face-on (`board-gloss-front`), the web shows 0.78 to 0.90 of the reference, a difference of 0.002 to 0.004.

## Sticker

| Measure | Cycles | Web |
|---|---|---|
| Face, front and turned 35° | 0.535, 0.409 | 0.524, 0.415 |
| Depth of the shadow, upper right (`sticker-close`) | 15 % | 41 % |
| Depth of the shadow, lowest part (`sticker-low`) | 20 % | 55 % |
| Shadow half gone after, upper right and lowest part | 0.08, 0.08 mm | 0.38, 0.43 mm |
| Brightest part of the cut edge over the face, upper right and lowest part | 1.42, 1.28 | 1.05, 1.00 |

For a flat sticker 0.1 mm thick, the shadow is nearly three times too deep and about five times too wide on both sides. The
pale line of the cut edge is almost missing. The reference's edge is stock of the same colour with a 0.02 mm rounding (assumed).

**Defect:** the open side of a sleeve bows outwards by up to 0.7 mm, but stickers stay on a flat plane. At x = 125, y = 95 the
board covers a large part of the sticker; at x = 125, y = 0 nearly all of it (`sticker-bow.jpg`, third and fourth picture).
Sleeves with film are not affected, since film presses the mouth shut.

## Film

| Measure | View | Cycles | Web |
|---|---|---|---|
| Flat film over the dark print | front, +35°, −35° | 0.026, 0.037, 0.060 | 0.024, 0.037, 0.054 |
| Brightest glint | +35°, −35° | 1.23, 1.65 | 1.17, 1.57 |
| Share of glints, top 20 mm | front, +35°, −35° | 0, 1.8, 7.5 % | 1.5, 8.6, 11.8 % |
| Share of glints, mouth 20 mm | −35° | 47 % | 35 % |
| Middle width of a glint | +35°, −35° | 1.1, 1.8 mm | 0.6, 0.9 mm |

**Matches:** the veil over the print, the strength of glints, a broad reflection near the mouth at −35°, short folds hanging
from the top edge and diagonal folds at the corner.

**Differs in shape** (`film-front`, `film-yaw35`, `film-yaw-35`):

- Simulated folds have rounded heads and swell in the middle. Many show a closed bright outline, because both flanks and the
  rounded end mirror the same lamp. Web folds are straight needles that taper evenly to a point.
- Simulated corner folds run side by side and wander. In the web they meet in one exact point, like a fan. The reference
  photographs do show creases converging on a corner, so only the exactness is in doubt.
- Next to the mouth, the simulation has short folds across the edge; the web has none there.
- The web also shows a long, thin, straight line slanting across the face, a thin line along the top edge and a few single
  bright specks. The simulation has none of them. It models no seam, handling marks or dust, so this proves nothing by itself.
- Face-on, all main lamps need a film slope of about 0.5 (26°). The simulated folds rarely reach that, so they stay nearly
  dark. The web's front glints are therefore steep creases, or a choice of effect.

**Limits of this reference:** cells of 0.45 mm and light smoothing cannot form strokes below about 1 mm, so the widths do not
show that web glints are too thin. The amount of spare film along each edge was prescribed, so the shares do not show that
the web has too many or too few. The hammered look in the lower part of `film-yaw-35` is partly noise of the solver. The dark
strip at the right of that picture is the closed side of the slab, where the web shows an open pocket.

## Corrections, in order

| | Change | File and constant | Evidence | Confidence |
|---|---|---|---|---|
| 1 | Let stickers follow the bowed panel, or keep the panel flat under them | `renderer/src/scene.ts`, `#stick` (flat `outer + lift`); bow in `core/src/shell.ts`, `mouthBend` | `sticker-bow.jpg` | Certain. Made since, in commit `560951b`, with a test against the mesh |
| 2 | Straight walls: `wall2` = 0.0005, wall slope ±1.0 for ±0.96, weight 0.38 for 0.33 | `renderer/src/glsl/vinyl.ts`, main loop | `record-tilt.music`, `groove-macro` | High |
| 3 | Add the light that meets both walls (below) | `vinyl.ts`, after the loop | `record-yaw30` | High |
| 4 | Multiply `along2` by `slope.x²` for the curved parts | `vinyl.ts`, main loop | Geometry; tried only together with 2 and 3 | High |
| 5 | Give the curved parts 0.24 for 0.34, as `profile()` does | `vinyl.ts`, main loop | `record-front` | Medium: depends on the rounding |
| 6 | Sticker shadow for thin stock: 0.2 for 0.55, 0.15 for 0.4, and a fifth of the width | `renderer/src/glsl/surface.ts`, `stickerFragment`: `reach = 0.25 + 2.2 * height`, factors 0.55 and 0.4, `exp(-d / 0.18)` | `sticker-low`, `sticker-close` | High for flat stickers; the new factors are scaled from the measured depths, not tried |
| 7 | Brighter cut edge, about 1.3 to 1.4 times the face | `surface.ts`, `stickerFragment`: the 0.5 blend over 0.09 mm | `sticker-close` | Medium |
| 8 | Folds with rounder heads and a swelling middle, and corner folds that do not share one point | `renderer/src/film/creases.ts`, tapers in `trace` and the `corners` cause | `film-yaw35`, `film-yaw-35` | Judged against photographs by two blind reviewers and made since for corner folds (`docs/reviews/2026-12-24-film-folds-blind.md`). Rounder heads were refused by an earlier review |
| 9 | Check the flank of glossy reflections | `renderer/src/glsl/studio.ts`, `boxSpecular` | `board-gloss-yaw35.beckmann` | Low |

Change 3 needs one more light lookup. With `x`, `y`, `z` the parts of `v` along `radial`, `around` and `n`:

- mirror normal: `normalize(v - around * y)`
- weight: `cover * 0.76 * (1 - close) * max(1 - |x| / z, 0)`
- strength: `fresnel((z + x) / √2) * fresnel((z - x) / √2)`
- variance: `along2 * (y², x²) / z² + wall2 + 2 * smooth2`

## Not finished

- The rest of the gap on tilted groove walls (see the trial).
- The wedge and the whole record carry no modelled music. Only their normals turn.
- No reference exists for coloured vinyl, foil, varnish, embossing, or the other light presets.
- Nothing here was compared with a photograph.
