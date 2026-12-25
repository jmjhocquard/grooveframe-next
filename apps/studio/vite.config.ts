import { cpSync, readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { defaultClientConditions, defineConfig, type Plugin } from 'vite';
import { SITE } from '../site/site.ts';

const artwork = resolve(import.meta.dirname, '../../packages/presets/artwork');

/** The artwork of the presets, served from its package and copied into the build. */
const presetArtwork: Plugin = {
  name: 'preset-artwork',
  configureServer(server) {
    server.middlewares.use('/artwork', async (request, response, next) => {
      const { createReadStream, existsSync } = await import('node:fs');
      const file = resolve(artwork, `.${decodeURIComponent((request.url ?? '').split('?')[0] ?? '')}`);
      if (!file.startsWith(artwork) || !file.endsWith('.svg') || !existsSync(file)) return next();
      response.setHeader('content-type', 'image/svg+xml');
      createReadStream(file).pipe(response);
    });
  },
  writeBundle({ dir }) {
    if (dir) cpSync(artwork, resolve(dir, 'artwork'), { recursive: true });
  },
};

/** The licences of everything that ended up in the build, in one file beside it. Fails when a package brings none. */
const licences: Plugin = {
  name: 'licences',
  generateBundle(_, bundle) {
    // The font comes in through a style sheet, which leaves no trace here.
    const folders = new Set([
      resolve(import.meta.dirname, 'node_modules/@fontsource-variable/schibsted-grotesk'),
    ]);
    for (const chunk of Object.values(bundle))
      if (chunk.type === 'chunk')
        for (const id of chunk.moduleIds) {
          const [folder] = /^.*\/node_modules\/(?:@[^/]+\/)?[^/]+(?=\/)/.exec(id.replace(/^\0/, '')) ?? [];
          if (folder) folders.add(folder);
        }
    const texts = [...folders].map((folder) => {
      const file = readdirSync(folder).find((name) => /^licen[cs]e/i.test(name));
      if (!file) throw new Error(`${folder} has no licence file.`);
      const about = JSON.parse(readFileSync(resolve(folder, 'package.json'), 'utf8'));
      const source = about.repository?.url ?? about.repository ?? about.homepage;
      return `${about.name} ${about.version}, ${about.license}\nSource: ${source}\n\n${readFileSync(resolve(folder, file), 'utf8').trim()}`;
    });
    const own = readFileSync(resolve(import.meta.dirname, '../../LICENSE'), 'utf8').trim();
    this.emitFile({
      type: 'asset',
      fileName: 'licenses.txt',
      source: `${[`Grooveframe Studio\n\n${own}`, ...texts.sort()].join(`\n\n${'-'.repeat(72)}\n\n`)}\n`,
    });
  },
};

// The condition by which this repository reads its packages from source. Nobody outside uses it.
export default defineConfig({
  base: './',
  define: { 'import.meta.env.VITE_SITE': JSON.stringify(SITE.url) },
  resolve: { conditions: ['grooveframe-source', ...defaultClientConditions] },
  plugins: [presetArtwork, licences],
  build: { target: 'es2022', sourcemap: true },
});
