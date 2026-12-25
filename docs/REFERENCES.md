# Reference matrix and visual acceptance criteria

Status: second version, 2026-12-24. Dimensions are now sourced; a few gaps remain and are listed.

Reference photographs are used for analysis only. They are not licensed for redistribution, so none is stored in this
repository, used as a texture or shown in the demos.

## Shrink-wrap: observations from individual images

| Reference | Kind | Observed |
|---|---|---|
| Corner macro of a sealed LP on a dark sleeve | Real photo | Creases converge on one point at the corner. Glints are thin, bright and broken into short strokes. A raised, uneven, whitish seam runs along one edge. Two near-parallel lines follow the other edge. A small patch of doubled film sits beside the corner. |
| Front view of a sealed kraft and green sleeve | Real product photo | The centre is clear and the print fully legible. Dense short strokes hang from the top edge, roughly perpendicular to it. There are a few sparse strokes in one bottom corner. The round sticker has a clean edge and a faint shadow. |
| Sealed LP on a stand, slightly from below | Real product photo | A fan of fine strokes at the mouth-side bottom corner, a vertical group of strokes on the mouth side, and one broad soft reflection near the spine. The rest looks unwrapped. |
| (same corner macro, second look) | Real photo | Glints take the colour of what they reflect: warm lamp and blue window side by side. Fine specks dot the flat film near the corner, and the film shows a broad soft reflection where it lies flat. |
| Dark square with long diagonal creases | Mockup | Fold vocabulary only: long tapering folds with a sharp glint on one flank. |
| Black square with perimeter crumple | Mockup | Fold vocabulary only: hard-edged reflections grouped at the perimeter, empty centre. |

### What this means

1. Film is seen through its **reflections**, not through tint or opacity.
2. Relief is concentrated at the perimeter and corners, and differs from edge to edge.
3. Glints have hard edges and broken lengths. Soft grey gradients read as frosted plastic.
4. The print stays saturated and sharp.

## Film acceptance criteria

Judged on a real GPU at 0°, ±16°, ±35°, a vertical tilt, grazing, and in corner macro. Numeric limits are provisional
until calibrated against the reference photographs.

| Id | Criterion |
|---|---|
| F1 | Face-on, the central 60 % of the cover changes in mean luminance by less than 3 % when the film is switched on |
| F2 | Face-on, glints are visible on at least two edges and two corners without switching light preset, for each of four seeds. A place counts when glints fill 0.5 % of it |
| F3 | Turning left and right by the same angle gives comparable glint coverage (ratio between 0.5 and 2) |
| F4 | No light or dark fringe outside the silhouette on white, mid-grey and black backgrounds |
| F5 | No line parallel to an edge unless it is a modelled seam |
| F6 | No reflection wider than a quarter of the cover clips to white |
| F7 | Two seeds give visibly different folds; one seed always gives the same folds |
| F8 | No crawling or flicker in glints during a slow turn: change that a frame of twice the size does not show stays below half of the real change (`tools/film/flicker.ts`) |
| F9 | An independent reviewer, shown captures without explanation, describes the wrap as shiny plastic film |

## Dimensions

Millimetres unless noted. **D** documented on the cited page, **R** derived by the arithmetic shown, **A** artistic
approximation chosen here. Values marked with a dagger (†) were checked a second time in the source document itself; the
others were read once, by a research agent. They are typical values, not any plant's cutting template.

### Records

| Quantity | 7 inch | 10 inch | 12 inch | Basis |
|---|---|---|---|---|
| Outer diameter | 174.6 | 250.8 | 301.6 | D† [RIAA] ±0.8 |
| Thickness at the label | 2.1 | 1.9 | 1.9 | D [RIAA]; 2.3 is the maximum† |
| Thickness at the rim bead | none on flat 7 inch | 1.9 | 1.9 | D [RIAA] |
| Thickness in the grooves | 1.1 | 1.1 | 1.1 light, 1.6 heavy | D† 0.66 to 1.32 for 7 inch; others R: label less 0.4 per side; heavy A, from the 1.63 to 1.83 average implied by 180 g |
| Bead crest diameter | – | 246.9 | 297.7 | D [RIAA] |
| Outermost recorded groove | 168.3 | 241.3 | 292.1 | D† [RIAA] maximum |
| Innermost recorded groove | 108 | 120.6 | 120.6 | D† [RIAA] minimum |
| Locked groove diameter | 98.4 | 106.4 | 106.4 | D [RIAA] |
| Raised label area | 90 | 100 | 100 | D [GZ] 90 to 91.5, and 95 to 101.6 |
| Paper label | 84 | 100 | 100 | D† [GZ]; other plants print 89 or 92 for 7 inch |
| Spindle hole | 7.24, or 38.2 large | 7.24 | 7.24 | D [GZ], [RIAA] |

Edge: both faces slope to the rim with an included angle of at least 80°; the bead blends into the grooves at 175° or
more (D [RIAA]). Weight: 140 g or 180 g for 12 inch (D† [GZ]).

### Grooves

| Quantity | Value | Basis |
|---|---|---|
| Included angle | 90° ±5°, so walls slope 45° | D† [RIAA] |
| Pitch | 150 to 400 lines per inch, 64 to 169 µm; about 113 µm for a 20-minute side | D [Hulko], [Boden] |
| Unmodulated width | 51 to 102 µm; land between grooves at least 5 µm | D [Boden], [Nep] |
| Lead-in pitch | 1.4 to 1.8 mm | D [RIAA] |
| Gap between tracks | spiral of 0.8 to 1.6 mm per turn | R from 16 to 32 lines per inch [Boden] |
| Run-out pitch | 4 to 13 mm | R from 2 to 6 grooves per inch [RIAA] |

**Highlight.** Reflection peaks where the half-vector is perpendicular to the groove (D [Raymond]). On concentric
grooves that is one diameter, so a light makes two opposite radial streaks that stay still while the record turns (R).
**Colours.** Diffraction is documented for lasers and at oblique angles only; the grooves are too coarse for the
rainbow of a compact disc (D [IOP]; R: 0.13° of spread at a 128 µm pitch). No rainbow is drawn by default.

### Outer sleeves (width × height per panel)

| Type | Panel | Spine | Glue flap | Basis |
|---|---|---|---|---|
| 12 inch single | 315 × 312 | 3 | 16 | D† [P-3] |
| 12 inch wide spine | 315 × 312 | 5 | 14 | D [P-5] |
| 12 inch gatefold | 315 × 312 | 6 | 17 | D† [P-G] |
| 10 inch single / gatefold | 265 × 260 / 264 × 260 | 3.5 / 4 | 15 / 25 | D [DMS] |
| 7 inch single / gatefold | 185 × 185 / 182 × 184 | 3 / 4 | 15 / 20 | D [P-7], [DMS] |

- **Single:** one sheet folded at the spine, flaps along top and bottom tucked inside, pocket open opposite the spine
  (R from the 633 × 350 blank†). Some 7-inch sleeves have no printable spine.
- **Gatefold:** one sheet whose inside panels fold over a horizontal edge; pockets open at the outer left and right
  edges; the one-record version has the front pocket glued shut (D† [P-G]).
- **Board:** 300 g/m² is about 0.40 mm, 350 g/m² about 0.48 mm (D [Inv], [April]); 280 to 400 g/m² is usual (D† [GZ]).

### Inner sleeves

12 inch: 304 × 309, centre hole 100 (D [P-I], [Neo]). 10 inch: 253 × 254, hole 100. 7 inch: 180 × 180, hole 84
(D [DMS]). Card 190 to 300 g/m². Thickness of plain poly-lined paper: not found, 0.1 per ply is used (A).

### Shrink-wrap

| Quantity | Value | Basis |
|---|---|---|
| Film | Polyolefin, 19 µm | D [MP], [BU] |
| Refractive index | 1.50 to 1.51, so 4.1 % reflected per surface | D [PH]; R |
| Layout | Centre-folded film closed by an L-shaped seal: one folded edge, three sealed edges | D parts [IPG], [RP]; layout R |
| Seal height | Centred on the thickness of the spine edge | D [RP] |
| Corners | Triangles of film that did not shrink ("dog ears"), caused by trapped air | D† [IPG] |
| Vents | Pin perforations | D† [IPG] |

Where the overlap sits on sealed records varies: collectors report the opening edge, the cover edges or the middle of
the back. Its position is therefore a setting.

### Stickers and finishes

Stickers: 45 and 60 circles, 51 and 76 circles or squares (D [PR], [24]); about 0.1 thick with adhesive (R [Av1]).
Flat spot varnish about 3 µm, raised 20 to 80 µm (D [MGI], [Flex]). Emboss 0.15 to 2.5, or 0.25 to 0.60 with foil
(D [Igg]). Matte lamination 12 to 30 µm (vendor page). Foil is a metallised layer far too thin to add relief (D [Kurz]).

### Not found

Zone thickness of 140 g and 180 g pressings, visible width of a track gap, film thickness after shrinking, and the
refractive index of record compound (rigid PVC, 1.54, is used: A).

### Sources

- [RIAA] <https://www.discolathe.com/.pdfs/RIAA_1978_LP:EP:45_standards.pdf>
- [GZ] <https://www.gzmedia.com/wp-content/uploads/2026/09/2026_Technical-Conditions-for-the-Production-of-Vinyl-Records.pdf>
- [Hulko] <https://www.gammaelectronics.xyz/audio_11-1969_how.html>
- [Boden] <https://www.worldradiohistory.com/BOOKSHELF-ARH/Technology/Technology-Radio/Basic-Disc-Mastering-Larry-Boden-1981.pdf>
- [Nep] <https://neptunemastering.com/process-cutting-lacquers/>
- [Raymond] <https://doi.org/10.1111/cgf.12300>
- [IOP] <https://spark.iop.org/cd-or-gramophone-record-grating>
- [P-3], [P-5], [P-G], [P-7], [P-I] Pallas product sheets for the 3 mm cover, 5 mm wide spine, 6 mm gatefold, 7 inch
  sleeve and 12 inch inner sleeve, under <https://www.pallasgroup.de/wp-content/uploads/>
- [DMS] <https://www.discmanufacturingservices.com/vinyl/templates>
- [Inv] <https://www.antalis.co.uk/mediashare/g4media/pdf/TS_EN_INVERCOTE_G_01_18082022.pdf>
- [April] <https://www.aprilasia.com/wp-content/uploads/2026/11/tds-silverpak-fbb-gc1-plus-us.pdf>
- [Neo] <https://neoplastik.eu/files/BR_en.pdf>
- [MP] <https://www.mercamer.fi/Download/23560/Application_of_the_month_2_Vinyl_Records_EN.pdf>
- [BU] <https://www.bagsunlimited.com/record-jacket-shrink-bags-13-12-x-15-75-gauge-archival-polyolefin-crystal-clear>
- [RP] <https://recordpackaging.com/packaging-machines/shrink-wrapper/semi-automatic-l-sealer/>
- [IPG] <http://www.cdhayes.net/FilmHlp/FilmHelp.pdf>
- [PH] Polymer Handbook, refractive index tables
- [PR] <https://programrecords.com/resources/>, [24] <https://www.2424vinylpressing.com/stickers>
- [Av1] Avery Dennison data sheet 08043
- [MGI] <https://mgi-fr.com/wp-content/uploads/2022/11/MGI-Equipment-Brochure-3D-Evo-V12-Web.pdf>
- [Flex] <https://www.flexpress.co.uk/spot-uv-guide/>
- [Igg] <https://www.iggesund.com/globalassets/iggesund/services/knowledge/iam/graphics-handbook/gh-pdf----en/embossing_and_debossing_in_practice.pdf>
- [Kurz] <https://www.kurz-graphics.com/en/hot-stamping/faq-hot-stamping/>
