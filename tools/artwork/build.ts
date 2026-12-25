/** Draws the demo artwork into packages/presets/artwork. Run it again after a change: `node tools/artwork/build.ts`. */
import { mkdirSync, writeFileSync } from 'node:fs';
import * as releases from './releases.ts';

const root = new URL('../../packages/presets/artwork/', import.meta.url);
for (const [name, draw] of Object.entries(releases)) {
  mkdirSync(new URL(`${name}/`, root), { recursive: true });
  const sizes = Object.entries(draw()).map(([part, svg]) => {
    writeFileSync(new URL(`${name}/${part}.svg`, root), svg);
    return `${part} ${Math.round(svg.length / 1024)}`;
  });
  console.log(`${name}: ${sizes.join(', ')} KB`);
}
