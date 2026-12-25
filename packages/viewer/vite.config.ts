import { resolve } from 'node:path';
import { defineConfig } from 'vite';

/**
 * The stand-alone files for pages without a build step: `grooveframe.js` registers the element and loads the engine when
 * a record comes near the screen; `embed.html` is the page for iframes.
 */
export default defineConfig({
  root: import.meta.dirname,
  resolve: { conditions: ['grooveframe-source', 'module', 'browser'] },
  build: {
    outDir: 'standalone',
    emptyOutDir: true,
    target: 'es2022',
    sourcemap: true,
    rolldownOptions: {
      output: {
        // Library mode leaves white space in place, for bundlers. These files go straight to a browser.
        minify: true,
        chunkFileNames: '[name]-[hash].js',
        postBanner:
          '/*! Grooveframe, MIT licence. Contains three.js, MIT licence. Full texts: licenses.txt */',
      },
    },
    lib: {
      entry: {
        grooveframe: resolve(import.meta.dirname, 'src/auto.ts'),
        embed: resolve(import.meta.dirname, 'src/embed-page.ts'),
      },
      formats: ['es'],
    },
  },
});
