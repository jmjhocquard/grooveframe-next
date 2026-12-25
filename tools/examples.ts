/**
 * Says in the manifests of the examples where the packages come from: by name once they are on npm (`npm: true` in
 * apps/site/site.ts), until then by the address of the release's files. A name that nobody has registered yet could be
 * registered by a stranger, whose code `npm install` would then bring in.
 *
 *   node tools/examples.ts [--check]
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { SITE } from '../apps/site/site.ts';

/** What each example imports itself. */
const IMPORTS: Record<string, readonly string[]> = {
  astro: ['core', 'viewer'],
  react: ['presets', 'react'],
  svelte: ['presets', 'viewer'],
  typescript: ['core', 'export', 'presets', 'viewer'],
  vue: ['presets', 'viewer'],
};
/** What the packages bring in. By address, each of them has to be named, or npm would ask the registry for it. */
const NEEDS: Record<string, readonly string[]> = {
  react: ['core', 'renderer', 'viewer'],
  viewer: ['core', 'renderer'],
  export: ['core', 'renderer'],
  presets: ['core'],
};
const root = resolve(import.meta.dirname, '..');
const check = process.argv.includes('--check');
const stale: string[] = [];
for (const [example, imports] of Object.entries(IMPORTS)) {
  const path = join(root, 'examples', example, 'package.json');
  const text = readFileSync(path, 'utf8');
  const manifest = JSON.parse(text) as { dependencies: Record<string, string> };
  const names = SITE.npm ? imports : [...new Set(imports.flatMap((name) => [name, ...(NEEDS[name] ?? [])]))];
  const from = (name: string) =>
    SITE.npm
      ? `^${SITE.version}`
      : `${SITE.repository}/releases/download/v${SITE.version}/grooveframe-${name}-${SITE.version}.tgz`;
  const others = Object.entries(manifest.dependencies).filter(([name]) => !name.startsWith('@grooveframe/'));
  const ours = names.map((name) => [`@grooveframe/${name}`, from(name)] as const);
  manifest.dependencies = Object.fromEntries(
    [...ours, ...others].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)),
  );
  const wanted = `${JSON.stringify(manifest, null, 2)}\n`;
  if (wanted === text) continue;
  stale.push(example);
  if (!check) writeFileSync(path, wanted);
}
if (check && stale.length) {
  console.error(`run "node tools/examples.ts": ${stale.join(', ')} name other packages than the site`);
  process.exit(1);
}
console.log(stale.length ? `written: ${stale.join(', ')}` : 'the examples agree with the site');
