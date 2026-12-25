/**
 * Collects the files of a release: every package as npm would publish it, and the stand-alone files as one archive.
 *
 *   node tools/release.ts <folder> <tag>
 *
 * Reads the results of `pnpm site`. Fails when the tag, the packages and the site do not name the same version, or when a
 * picture of the site has not been drawn yet: its build only warns, so that work on it can go on.
 */
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { downloadZip } from 'client-zip';
import { GALLERY, WIDE } from '../apps/site/gallery.ts';
import { SITE } from '../apps/site/site.ts';

const [folder, tag] = process.argv.slice(2);
if (!folder || !tag) {
  console.error('usage: node tools/release.ts <folder> <tag>');
  process.exit(2);
}
const root = resolve(import.meta.dirname, '..');
const out = resolve(folder);
if (tag !== `v${SITE.version}`)
  throw new Error(`The tag is ${tag}, but the site names version ${SITE.version}.`);

const site = join(root, 'apps/site/dist');
const scenes = readdirSync(join(site, 'scenes')).map((name) => name.replace('.json', ''));
const missing = [
  ...scenes.map((name) => `apps/studio/public/presets/${name}.webp`),
  ...['share.jpg', ...scenes.map((name) => `${name}.webp`), ...WIDE.map((name) => `${name}-wide.webp`)].map(
    (name) => `apps/site/pictures/${name}`,
  ),
  ...Object.values(GALLERY)
    .flat()
    .map(({ name }) => `apps/site/pictures/guide/${name}.webp`),
  'docs/pictures/records.webp',
].filter((path) => !existsSync(join(root, path)));
if (missing.length)
  throw new Error(`Run \`node tools/preset-pictures.ts\` first. Not drawn yet:\n${missing.join('\n')}`);
mkdirSync(out, { recursive: true });

for (const name of ['core', 'renderer', 'viewer', 'react', 'export', 'presets']) {
  const cwd = join(root, 'packages', name);
  const { version } = JSON.parse(readFileSync(join(cwd, 'package.json'), 'utf8')) as { version: string };
  if (tag !== `v${version}`) throw new Error(`The tag is ${tag}, but ${name} has version ${version}.`);
  execFileSync('pnpm', ['pack', '--pack-destination', out], { cwd, stdio: 'inherit' });
}

const standalone = join(root, 'packages/viewer/standalone');
const files = readdirSync(standalone)
  .filter((name) => !name.endsWith('.map'))
  .map((name) => ({ name: `grooveframe/${name}`, input: readFileSync(join(standalone, name)) }));
const archive = await downloadZip(files).arrayBuffer();
writeFileSync(join(out, `grooveframe-standalone-${SITE.version}.zip`), new Uint8Array(archive));
