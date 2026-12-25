# Independent review: records, stickers and finishes

Date: 2026-12-24. A fresh reviewer saw 27 engine captures (`captures/review-5`, commit `c3d5a3e`) without being told what to
expect, measured them, and compared the records with photographs found on the web. Scores: records 6.5, stickers 5.5, finishes 6 out
of 10. For stickers and laminates no photographs were found, so those findings rest on trade knowledge.

| | Finding | Answer |
|---|---|---|
| 1 | Clear vinyl: grooves as clear as the run-out | Corrected. Light now bends or turns back at every groove wall it meets, on both faces, so grooves are frosted and the run-out stays clear |
| 2 | Marble looks like a map, with hard borders | Corrected. The pattern is drawn out along the flow of the press and its borders melt |
| 3 | Smoke reads as black | The test colour was too dark, not the material: a colour is what one thickness of vinyl lets through. The studio offers a lighter smoke |
| 4 | Uncoated and matte board cannot be told apart | Corrected. Ink sinks into uncoated board: weaker darks, a faint mottle, fibres close up |
| 5 | Smooth, airbrushed areas between the streaks | Corrected. Groove spacing now varies from turn to turn around the same mean, as on a cut side |
| 6 | Clipped, chrome-like glare in the gallery light | Corrected. The same light comes from larger, dimmer lamps |
| 7 | At 82 degrees the run-out is far too dark | Corrected. Surfaces mirror the visible backdrop at glancing angles |
| 8 | Sticker edge shows a broad band | Corrected: half as wide |
| 9 | Sticker shadow has a flat step | Open, minor |
| 10 | Sticker paper has no fibre | Corrected close up |
| 11 | Gloss laminate looks milky | Corrected: smoother coat |
| 12 | Lead-out hard to see | Cut a little wider; still faint at a distance |
| 13 | No ring of the die on the label | Added, a tenth of a millimetre high |

Also corrected: worn edges on dark folds looked like an evenly dashed line. The wear now comes in long uneven stretches.

What the reviewer asked to keep: dimensions, streaks that stay radial, move with the light and break at each track, track gaps, the
absence of moiré, the raised rim and the linen weave.

After the corrections F1 to F7 pass on `captures/film-l1`, and a frame of a bare record still takes 5.4 ms at 1600 by 1600 pixels.
The corrected pictures have not been reviewed independently yet.

## Second look by the same reviewer

The same 27 shots on commit `e1fad24` (`captures/review-6`). Scores: records 7 (was 6.5), stickers 6 (5.5), finishes 7 (6). No finding
clearly blocks a release. No new photographs were looked up. A second, fresh reviewer saw the same pictures; see the next section.
Nothing below has been corrected yet.

| Finding | Result |
|---|---|
| Uncoated and matte apart (4), chrome glare (6), reflection at 82 degrees (7), label ring (13) | Solved |
| Clear (1) | Better: grooves 195/211/212, run-out 186/200/201. The run-out still looks like pale blue plastic. Show it over a pattern |
| Marble (2) | Better, but now looks airbrushed: real ones mix soft wisps with fine, sharp filaments |
| Flat areas between streaks (5) | Better in `overhead` and `rot90`; `p0` and `p65` still vary by about one level |
| Sticker edge (8), sticker and board grain (10), gloss (11) | Better. The edge is still 3 to 4 pixels wide seen from the front, the board has no grain, gloss has no defined reflection edge |
| Smoke (3), sticker shadow (9), lead-out (12) | Unchanged. Smoke was photographed with the old dark test colour |

New: the ink on uncoated board is blotched like a sponge print, where real board varies at the scale of fibres (should fix, high
confidence). `marble` has an unnatural straight colour edge at the lower left rim, x 100 to 175, y 430 to 455 (should fix). The far
side of the run-out is two to three times brighter than the near side in `p65` and `p82` (minor). Textured and satin are now almost
the same colour (minor).

## A fresh reviewer on the same pictures

Did not know the earlier findings. Scores: records 6 (black about 7, clear and smoke about 3), stickers 5, finishes 5. Compared with
photographs: Commons "12in-Vinyl-LP-Record-Angle.jpg" and "His Master's Voice (red trans) ubt 24.jpeg", swirl pressings 301, 324 and
325 at urpressing.com, linen cards at printninja.com. None was found for colourless or smoke vinyl, a sticker edge in close-up, or
the laminates, so those judgements rest on general knowledge. Nothing below has been corrected yet.

| Finding | Weight |
|---|---|
| Clear and smoke look opaque: clear is brighter than its backdrop in green and blue, smoke passes 8 % at opacity 0.35. Test over a printed background | **Blocks release** |
| Gloss is a foggy glow without a recognisable light shape; real gloss mirrors lamps with fairly defined edges | **Blocks release** |
| Highlights on black are too smooth: the photograph has two to three times more fine grain and ends in sparkle and ragged streaks | Before close-ups |
| Marble looks like a liquify filter; real ones have fine, sharp, radial streaks | Before close-ups |
| Sticker and board have no fibre, coating grain or halftone at 46 pixels per millimetre; the sticker edge is too clean | Before close-ups |
| Satin is almost matte with a haze | Before close-ups |
| Uncoated ink is blotched at 20 to 40 pixels; real mottle is finer | Before close-ups |
| Linen repeats too exactly (correlation 0.86 after four repeats, 0.2 to 0.3 in the photograph) and is coarse: 1 mm against about 0.65 | Before close-ups |
| Track gaps are wide, soft and pale; in the photograph thin, crisp and dark. `p0` is flat. Labels lack paper grain | Minor |

The two reviewers agree on clear, smoke, gloss, marble, uncoated board and the missing grain. They differ on whether this blocks a
release; the stricter view counts. The first reviewer asked to keep the linen weave, the second found it too regular.
Keep, by both: radial streaks broken by the tracks, proportions, raised rim, label ring, thickness of the sticker.

## Corrections after both reviews

Made on 2026-12-24. **Not yet reviewed independently**; the pictures for that are `captures/review-8`.

| Finding | Correction |
|---|---|
| Clear and smoke look opaque | New light path, measured against Cycles (`blender/COMPARISON.md`). Smoke with the reviewed colour now lets a print show through |
| Gloss has no light shape | The coat was too rough, not the lamps too soft: bare lamps stayed foggy at the old value. Now 0.009, with a slight waviness |
| Satin almost matte | Smoother: 0.11 instead of 0.22 |
| Highlights too smooth | Loudness varies along each turn and from turn to turn. Flicker in a slow turn stays at 0.29 of the real change |
| Marble like a liquify filter | Redrawn: sharp filaments along the radius, soft only in places |
| Uncoated ink blotched | Mottle of 0.5 and 1.2 mm instead of 3 and 6 |
| Linen too regular and coarse | Threads of 0.46 mm that wander and vary in thickness. After four repeats the pattern still correlates 0.25 down and 0.16 across |
| No grain, coat or halftone close up | A four-colour screen of 175 lines an inch and a grainy coat below 0.07 mm a pixel. Averaged, the lightest and strongest colours stay within 1.2 % of the plain print; blank white paper gets no dots |
| Sticker edge too clean, shadow with a step | Slightly torn cut; one smooth shadow, deeper below, close to Cycles |
| Labels lack paper grain | Fibres and a grain of 0.36 mm |

Open: track gaps are unchanged; the far side of the run-out is brighter than the near side at
steep angles.

## Third round: two reviewers on the corrected pictures

Both saw the same 30 pictures (`captures/review-8`, commit `ea9c1bc`), one starting with the records, one with the print. The first had
seen the subjects of recent commits, so that look was not perfectly blind. Both compared with photographs from Wikimedia Commons; none
were found for laminates, linen, foil or stickered sleeves. What has been corrected since stands after the table.

| | Records first | Print first |
|---|---|---|
| Black, full view and close | 7 | 8 and 5.5 |
| Transparent | 6.5 | clear 6.5, smoke 5, red 7 |
| **Marbled** | **3.5** | **5.5** |
| Finishes | 6.5 | 6 to 7 at best; linen 3 and textured 4 in full view |
| Stickers | 7 | paper 7.5, glossy 5.5 |
| Label, halftone | 6 | 7, 8.5 |

Both say no to a release because of the marbled record alone.

| Finding | Who | Weight |
|---|---|---|
| Marble: thin streaks break into rows of dots, visible at normal size | Both | **Blocks release** |
| Marble: every streak radial and hard-edged. One says plants press soft, curling veins with mid-tones over 30 to 80 % of the surface (13 % here); the other finds the radial flow right | One against one | **Blocks release** for the first |
| Marble: the records in two pictures (`c1`, `c2`) carry the same pattern in other colours | Print first | Blocks release if it cannot be varied |
| Black close up: smeared dashes like brushed metal instead of crisp lines with sparkle | Both | Before close-ups |
| Black at an angle is charcoal; track gaps are pale instead of dark | Records first | Before close-ups |
| Gloss is nearer to semi-gloss: the lamp's edge fades over 48 to 50 mm | Both | Before close-ups, minor |
| Smoke over a plain backdrop reads as opaque grey | Both | Before close-ups |
| Clear vinyl: highlights too weak, rim barely bends what is behind; print beneath slightly milky | One each | Before close-ups |
| Linen and textured cannot be told apart at product distance; embossed board should break up a reflection | Both | Before close-ups |
| Lifted glossy sticker looks domed: even highlight, thin shadow all round | Print first | Before close-ups |
| Contact shadow under sleeves weak | Records first | Minor, but the most visible |
| Foil turns brown at some angles; matte has no haze; artwork edges wobble close up; label grain faint | One each | Minor |

To keep, by both: halftone, place of the highlights on black, sharp dead wax and softened grooves of clear vinyl, uncoated mottle, the cut edge
of stickers.

### Corrected after the third round

Neither correction has been seen by an independent reviewer yet.

- **Marble** is built anew. The second compound is a density that lies in folded veils: dark along the fold, fading off to one side, thin
  and thick in turn, hairy towards the rim, turning round the label by an amount that changes from place to place. Before, it was a border
  between two colours. The rows of dots came from measuring the width of a line with derivatives of the pattern itself, which graphics
  processors take in blocks of four pixels; the width now follows from the place on the disc. None are left in the two records enlarged
  three times (`captures/marble-5`). The pattern can be varied: it depends on the seed, the record and the side.
- **Black close up**: the wave of the groove now shows as sparkle where turns are too fine to be drawn one by one, and the smeared dashes
  are weaker (`captures/black-2`). In full view the change can hardly be seen. Agreement with Cycles stayed the same: tilted
  peak 0.123 (before 0.124), brightest 1 % of the macro view 0.190 (before 0.190, Cycles 0.255).

| Measured afterwards | Before | Now | Limit |
|---|---|---|---|
| Flicker in a slow turn, share of the real change: black | 0.29 | 0.37 | 0.5 |
| the same: clear | 0.32 | 0.33 | 0.5 |
| the same: marbled | 0.14 | 0.29 | 0.5 |
| One frame of 1600 x 1600 on a Radeon RX 9070 XT: two black records | 6.3 ms | 5.9 ms | |
| the same: marbled, two and four colours | not measured | 6.8 and 7.2 ms | |

So both corrections cost some calm in motion. The limit is the one set for the film (F8).

Second round of corrections, the same evening:

- **Gloss**: most of the softness was in the lamps, not in the cover. The four lamps in front of the product faded over 45 mm at top and
  bottom and dimmed by a quarter at the rim and half in the corners. They now end within about 15 mm, like a real softbox, and dim by a
  fifth and two fifths. The coat is smoother (0.004 for 0.009) and waves more slowly, as laminate does.
- **Linen and textured** differ at product distance: linen spreads a highlight into a cross, because threads lean across or along but
  never both, and shows some thicker threads; embossed board shows soft pebbles of 2 to 3 mm.
- **Lifted sticker**: the edge came loose all round, which is the shape of a dome. It now comes loose on one stretch, in the
  direction the mesh already used, and lies flat elsewhere. Glossy stickers are smoother (0.012 for 0.045).
- **Edges of artwork close up**: SVGs are limited by memory instead of length. Covers get 3072 px instead of 2048 where the device allows
  textures of 4096, and a spine may use the longest texture (42 px high instead of 21).

All Cycles references were rendered again with the new lamps (`captures/blender-ref2`). The agreement did not change: matte board 4 to 9 %
brighter than Cycles, flat film 0.77, 1.04 and 1.14 of it, grooves, clear vinyl and floor shadow as before. F1 to F4, F6 and F7
pass (`captures/film-q`), F8 is 0.39 to 0.41, and records flicker as before.

### Checked and left as it is

- **Shadow under sleeves.** One reviewer called it weak. A new reference in Cycles (`blender/scripts/floor.py`, compared by
  `shadow.py`) says otherwise. Share of the floor's light that a standing sleeve takes, on average over the floor in view: engine 4.8 %, Cycles
  4.0 % with a black sleeve and 3.1 % with a red one, whose print lights the floor. Close to the board (`floor-close`): 11.3, 9.7 and
  5.3 %. The thin dark line where the board stands is there in both, somewhat paler in the engine (40 to 55 % against 50 to 65 %). So the
  engine's shadow is if anything too deep, because it leaves out the light that the sleeve throws on the floor. Adding that light would be
  the improvement, not a darker shadow.
- **Clear ring round the label**, wider in the engine than in Cycles: by design. The reference is cut down to the last groove there can be;
  in the engine the music ends 2 to 22 % earlier, as on real records. All groove figures are taken between 80 and 140 mm, where both have grooves.
- **Scale of the halftone**: right as it is. The dots stand 0.145 mm apart, 175 lines an inch. Measured along the diagonal that gives the
  reviewer's 127 (175 / √2 = 124).
- **Black at an angle, pale track gaps, brown foil**: Cycles shows the same record in the same charcoal, with gaps that are pale at the front and
  dark inside the streaks (`captures/g9`). They mirror the large lamp overhead. Gold foil turns brown where it mirrors the dark room, as gold
  does; there is no reference render of foil.

## Fourth round: two new reviewers, after these corrections

Both saw `captures/review-9` (33 pictures) without any history, one starting with the records, one with the print. Both again say no to a
release as a set, and yes once the blockers are gone.

| | Records first | Print first |
|---|---|---|
| Black, full view and close | 7 and 5 | 8 and 5 |
| Clear, smoke, red | 6, 4, 7 | 6, 5, 7 |
| Marbled, full view and close | 4 and 5 | 5 and 4 |
| Uncoated, matte, satin, gloss, textured, linen | 7, 6, 7, 7, 6, 7 | 7, 6, 7, 6, 6, 7 |
| Stickers, label, film, foil | 5, 6, 6, not scored | 5, 6, 7, 4 |

| Finding | Who | What was done |
|---|---|---|
| **Marble: a mirrored figure under the label, ribs, silk instead of torn veins** | Both, blocks | Twelve seeds showed that such figures were common, and the default seed was among the worst. Rebuilt a third time, after eight plant photographs: one colour rules; the other is a faint mottling, thin torn arcs round the label and short hairs towards the rim. No figure in twelve seeds (`captures/seeds-2`) |
| Marble: two discs with one pattern | Both | Both pictures had been given the same seed. The seed, the record and the side change the pattern |
| **Smoke on a plain backdrop reads as opaque grey** | Both, blocks | The material is right, the view is not. Cycles, given the same dye, lets 0.130 of the light of an even card through the run-out and 0.101 through the grooves; the engine 0.135 and 0.113. An evenly dyed disc before an even backdrop *is* an even grey. Pictures of it need something behind the record |
| **Foil reads as brown ink** | Print first, blocks; the other keeps it | Metal now also mirrors a pale set around it, as in a product photograph. Not checked against a reference |
| **Records without a shadow hover** | Print first, blocks; minor for the other | The pictures were asked for without a ground. `background.ground: "wall"` lays a record on a surface. Trying it showed a fault: the sky was blocked by a square instead of a disc, whose corners stuck out as a shadow. Corrected, with a test. The shadow under a lying record is still thin |
| Sparkle close up looks like worn paint | Both, close-ups | Longer glints were the wrong cure. A new reference with music at this distance (`record-near`) shows sharp dots a pixel or two across, dense in the highlight. The engine now draws such dots at every distance, and its loudness bands are weaker |
| Loose sticker looks like a dome | Both, close-ups | It now comes loose at a lower corner, where its shadow shows. The outline still does not change |
| Gloss: waves too coarse and even | Print first | Corrected on 2026-12-25, not seen by a reviewer. Waves of 4.4 mm were so steep that a quarter of the reflection folded over itself, so the edge of a lamp broke into flakes like a cloud. Now the coat bends over 19 mm and ripples finely only in places; 5 % still folds |
| Film: folds at the top edge like the teeth of a saw; they stop abruptly | One each | Open |
| Boards perfectly flat, with perfect corners | Both, minor | Open |
| Label: faint shading like slices of a pie | Records first, close-ups | A fault: the pressed ring's slope was averaged into 33 mm of flat paper, so the label was lit like a cone, and the playing surface a little too. Corrected in the mesh, with a test |

Measured after this: flicker of black 0.44, clear 0.35, marbled 0.26 (limit 0.5; 0.39, 0.34 and 0.23 before the new glints); a frame at 1600 × 1600 takes 7.1 to 7.2 ms with two black
records, 6.2 to 7.1 ms with a marbled one of two colours and 7.0 to 7.9 ms with four (two runs). These corrections have not been seen by a reviewer.

Also open from before: highlights and rim of clear vinyl, haze of matte, grain of labels.

## Fifth round: two new reviewers, after the corrections of the fourth

Both saw 21 pictures (`captures/review-11`) under neutral names and without any history. Both say **no to a release as a set**. Means: 5.6 (records
first) and 6.0 (packaging first). Ten and nine pictures block.

| Picture | Records first | Packaging first |
|---|---|---|
| Black: standing, lying, near, close | 8, 6.5, 4, 4 | 8.5, 7, 4.5, 4.5 |
| Clear in its sleeve; smoke over a print; smoke standing | 6.5, 4.5, 4 | 7, 6, 6 |
| Marbled: navy, red, teal, white, close | 4, 6.5, 6, 5.5, 3 | 5.5, 6, 6.5, 7, 4 |
| Foil: front, turned, close | 7.5, 7, 5 | 7.5, 6.5, 5 |
| Sticker, film, label | 6.5, 5.5, 5.5 | 6.5, 5.5, 5.5 |
| Seven-inch, gatefold, box | 7.5, 5.5, 5 | 8, 4.5, 5.5 |

| Finding | Who blocks | State |
|---|---|---|
| **Glints of black vinyl close up are flakes, 2 to 6 pixels wide** | Both | Reworked, not seen by a reviewer. The separate glints are gone; each turn carries one wave, so the grain is dashes one groove wide, only where a highlight fades. The strength (1.4 cm/s) comes from the fades on a photograph of **one** real record; two rings with a flat-topped highlight were left out. Contrast of the grain is still lower than there: 28 to 31 % against 45 to 54 % |
| **Marble looks like dry brushwork: blunt ends, comb lines, pale cracks close up; grooves and gloss hardly show on it** | Both | Rebuilt, not seen by a reviewer: veils with a crinkled border that thin out to one side, mixed as pigments |
| **Foil has saw-tooth edges close up** | Both | Corrected, not seen by a reviewer: masks of 2048 pixels, edges one pixel wide. The lemon yellow came from the screen curve, which now keeps the hue of bright colours |
| **Box: spine looks veiled, grain of the paper three times too coarse, no lid line** | Both | Corrected, not seen by a reviewer. The veil was blank paper mixed in at the border of the picture. Lid and base now meet flush on a collar, with a seam |
| **Film: comb of pointed folds along the top edge** | Both | Left as it is. A photograph of a real wrap shows just such a comb. The spiky star in the lower left corner is gone: corners that shrank well keep a few strokes. Glare over the title is what the lamps give and stays |
| **Gatefold: the fold is a flat dark strip, the picture breaks in it** | Packaging first; minor for the other | Corrected, not seen by a reviewer: both inside pictures run over the fold and meet in its middle; no wear inside a fold |
| **Smoke before a plain backdrop looks opaque** | Records first; minor for the other | Material checked with Cycles, see above. Its floor shadow is nearly as dark as that of a black record, as it should be: shadows count the light that passes, and that is 11 to 14 % for this dye, here and in Cycles |
| **Transparent disc without a shadow** | Records first | The picture was asked for without a ground |
| Run-out and track gaps are flat grey | Both, minor | Narrower, as in the photographs. The grey is the top lamp mirrored in smooth vinyl: Cycles shows the same brightness there (0.065, engine 0.064), so it stays |
| Hole of clear vinyl is ragged in the sleeve picture | Both, minor | Open |
| Shadow under a lying record too thin | Packaging first, minor | Open |

Keep: the standing black record, the seven-inch single, the foil's change with the angle and its grain, the labels, the rim, the floor shadows of
standing products, print seen through smoke.

Measured after the corrections: flicker of black 0.30, clear 0.25, marbled 0.29 (limit 0.5), film 0.39 to 0.42 (F8). F1 to F4, F6 and F7
pass on `captures/film-r`. A frame at 1600 × 1600 takes 6.4 to 7.4 ms with two black records, 8.5 to 8.8 ms with a marbled one of two colours and 9.7 to
10.0 ms with four (two runs), so marble became slower.

Found on the way: the noise that closes around the disc wrapped its cells by a division of floats, which can fall just short of 1. The same marble
came out differently in one sector when the shader was compiled another way, and could have differed between graphics cards. Cells are now
wrapped in whole numbers; two differently written versions of the shader then agreed to 77 to 84 dB.

The reviewers had only ever been shown marble. A sheet of all patterns showed that splatter looked like camouflage, and that the borders of swirls,
segments and cores looked torn. All four were drawn anew after photographs from a pressing plant: soft round drops that run into smears around the label; one broad
spiral, crisp on one side and fading on the other; nearly straight borders with a breath of colour across them; a core with short rays. No reviewer
has seen them either.
