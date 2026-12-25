/**
 * Adds the stand-alone files of earlier releases to the built site, because a deployment replaces everything:
 *
 *   node tools/earlier.ts <folder with archives> [site]
 *
 * Each `grooveframe-standalone-1.2.3.zip` becomes the folder `v1.2.3/`. Files of the engine that only an earlier release of the
 * same major version has are also laid beside the newest ones: a page opened before the update, or a cached
 * `grooveframe.js`, still asks for them by name. Nothing that the present build wrote is replaced.
 */
import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const [folder, site = 'apps/site/dist'] = process.argv.slice(2);
if (!folder) {
  console.error('usage: node tools/earlier.ts <folder with archives> [site]');
  process.exit(2);
}
const archives = existsSync(folder) ? readdirSync(folder) : [];
for (const archive of archives) {
  const [, version, major] = /^grooveframe-standalone-((\d+)\.\d+\.\d+)\.zip$/.exec(archive) ?? [];
  if (!version) continue;
  const work = mkdtempSync(join(tmpdir(), 'grooveframe-earlier-'));
  try {
    execFileSync('unzip', ['-q', resolve(folder, archive), '-d', work]);
    const files = join(work, 'grooveframe');
    const keep = { recursive: true, force: false, errorOnExist: false };
    if (!existsSync(join(site, `v${version}`))) cpSync(files, join(site, `v${version}`), keep);
    if (existsSync(join(site, `v${major}`))) cpSync(files, join(site, `v${major}`), keep);
    console.log(`Kept the files of ${version}`);
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
}
