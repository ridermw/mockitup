import { defineConfig } from 'tsup';

export default defineConfig({
  entry: { cli: 'src/cli/index.ts' },
  format: ['esm'],
  target: 'node20',
  platform: 'node',
  outDir: 'dist',
  clean: false,
  splitting: false,
  sourcemap: false,
  banner: { js: '#!/usr/bin/env node' },
  // Loaded on demand by `export --render-frames`. Not bundled.
  external: ['playwright'],
});
