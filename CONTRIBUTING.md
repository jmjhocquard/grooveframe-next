# Contributing

Reports and changes are welcome. For anything larger than a correction, open an issue first.

## Reporting a picture that looks wrong

Attach the configuration (in the studio: Output, copy configuration), the browser and the graphics card. If you can, add a photograph of the real thing:
materials are judged against photographs, not against taste.

## Changing the code

- `pnpm check` has to pass, and `pnpm test:browser` for anything that draws or can be clicked.
- New behaviour needs a test. A test is not loosened to make it pass.
- The format is public. Settings may be added; none is removed or renamed within version 1.
- After a change to a material, compare it with a photograph and with the reference scenes in `blender`, and renew the pictures with
  `node tools/preset-pictures.ts`.
- Artwork must be your own. Do not add photographs or covers of others.

`docs/DESIGN.md` explains how things are built and why, `docs/RELEASING.md` how a version is published and taken back.
