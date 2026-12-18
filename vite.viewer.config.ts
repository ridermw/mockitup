import { defineConfig } from 'vite';

export default defineConfig({
  root: 'src/viewer',
  base: './',
  build: {
    outDir: '../../dist/viewer',
    emptyOutDir: true,
    assetsInlineLimit: 100000,
    cssCodeSplit: false,
    chunkSizeWarningLimit: 1200,
    rollupOptions: { output: { codeSplitting: false } },
  },
});
