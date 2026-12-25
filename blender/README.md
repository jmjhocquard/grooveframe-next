# Reference renders

Blender scenes that check the web renderer. They build the same objects in full geometric detail and render them in Cycles
under the same lights. Nothing here ships with the product. The findings are in `COMPARISON.md`.

Used with Blender 5.3.1 and Node 26 (`views.mjs` reads the engine's TypeScript sources directly). No external assets are
needed.

## Contents

| File | Purpose |
|---|---|
| `views.json` | The views: pose, camera and sizes, written by `scripts/views.mjs` from the engine's own framing |
| `scripts/views.mjs` | Also writes the shot lists for the web captures, at −3, 0 and +3 stops |
| `scripts/run.sh` | Starts one background Blender at a time. Under WSL it translates paths and waits for free memory on the host |
| `scripts/render.py` | Builds one view and renders it to a linear EXR file |
| `scripts/studio.py` | Axes, camera, softboxes, room, materials, render settings |
| `scripts/record.py` | Record with every groove modelled |
| `scripts/clear.py` | Clear record over a printed card; `--card stripes`, `plain` or `black`; `--dye '#30343a'` colours the compound, `--modulation 3.5` adds music |
| `scripts/board.py` | Printed board and sticker |
| `scripts/floor.py`, `scripts/shadow.py` | A sleeve standing on a floor (`--standing print`, `black` or `none`); compares the share of light its shadow takes with the engine |
| `scripts/film.py` | Cloth simulation of the shrink film at one corner, and its material |
| `scripts/images.py`, `scripts/measure.py` | Screen curve, picture pairs and all numbers in `COMPARISON.md` |
| `scripts/check_noise.py` | Measures the noise used for music |
| `scenes/film-corner.npz` | Result of the film simulation |
| `scenes/*.blend` | Editable scenes. Grooves and stickers are cross-sections with a Screw modifier |

Units are millimetres, in the engine's axes: front +Z, up +Y, spine −X. `studio.WEB` turns them into Blender's axes once, at
the top of each hierarchy.

## Commands

Run these from the root of the repository, after `pnpm install`.

```bash
export BLENDER=/path/to/blender   # blender.exe on the Windows host also works under WSL

# 1. Views, and shot lists for the web captures
node blender/scripts/views.mjs captures/blender-shots

# 2. The film. About four minutes; its result is already in scenes/
blender/scripts/run.sh film.py --out blender/scenes/film-corner.npz

# 3. References: 5 to 30 seconds each on a graphics card
blender/scripts/run.sh render.py --view record-yaw30 --out captures/blender-ref --samples 256
blender/scripts/run.sh render.py --view record-yaw30 --out captures/blender-ref --samples 256 \
  --name record-yaw30.music --modulation 3.5

# 4. Web captures of one list: board, record, grooves or film
node tools/capture.ts product/ captures/blender-web \
  "shots=$(node -p 'encodeURIComponent(fs.readFileSync("captures/blender-shots/record.json", "utf8"))')"

# 5. Numbers and side-by-side pictures
blender/scripts/run.sh measure.py --ref captures/blender-ref/ --web captures/blender-web/ --out captures/blender-compare/
blender/scripts/run.sh measure.py --ref captures/blender-ref/ --web captures/blender-web/ --out captures/blender-compare/ \
  --variant .music
```

Give folders with a slash in them, so that `run.sh` recognises them as paths.

Views: `record-front`, `record-yaw30`, `record-tilt`, `record-near`, `clear-tilt` and `clear-front` (also with `.black` and `.plain`, which need the
matching `--card`), `clear-yaw30.black`, `groove-macro`, `groove-close`, `board-matte-front`,
`board-matte-yaw35`, `board-gloss-front`, `board-gloss-yaw35`, `sticker-close`, `sticker-low`, `film-front`, `film-yaw35`, `film-yaw-35`.

Useful options of `render.py`: `--device CPU` (8 threads), `--size`, `--save <file.blend>` with `--no-render`,
`--modulation` (music, cm/s), `--polish`, `--fillet`, `--bounces 0`, `--coat beckmann`, `--no-drape`, `--film-smooth`.

## Choices

- **Grooves:** all of them are modelled, as closed rings. One sector of 5.6° (5° for the macro) is spun from the
  cross-section and repeated as instances, so a whole record needs little memory. Music turns the normals of the walls and
  does not move them.
- **Film:** one thin sheet that reflects like two faces of index 1.5 and lets the rest pass straight. Light cannot be
  sampled through a refracting solid, which would leave the board dark or noisy.
- **Film shape:** only the spare length near the edges is prescribed. The solver decides where folds appear. Its jitter from
  cell to cell is smoothed (`--film-smooth`).
- **Numbers:** no denoiser and no clamping, since both change highlights.
