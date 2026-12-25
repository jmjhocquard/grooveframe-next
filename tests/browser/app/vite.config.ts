import { defaultClientConditions, defineConfig } from 'vite';

// The condition by which this repository reads its packages from source. Nobody outside uses it.
export default defineConfig({ resolve: { conditions: ['grooveframe-source', ...defaultClientConditions] } });
