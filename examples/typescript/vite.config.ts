import { defineConfig } from 'vite';

export default defineConfig({
  build: {
    rolldownOptions: { input: ['index.html', 'collection.html', 'album.html', 'headless.html'] },
  },
});
