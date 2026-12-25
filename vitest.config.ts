import { defineConfig } from 'vitest/config';

export default defineConfig({
  // Tests run against the sources, so a stale build can never make them pass.
  resolve: { conditions: ['grooveframe-source'] },
  ssr: { resolve: { conditions: ['grooveframe-source'] } },
  test: {
    include: ['packages/*/test/**/*.test.ts', 'apps/*/test/**/*.test.ts'],
    // Some tests send thousands of rays at a mesh: a second or two alone, much longer on a busy machine.
    testTimeout: 30_000,
  },
});
