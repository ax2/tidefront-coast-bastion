import { defineConfig } from 'vite';

export default defineConfig({
  base: './',
  server: { host: true, port: 5183 },
  build: {
    target: 'es2020',
    outDir: 'dist',
    assetsInlineLimit: 0,
    chunkSizeWarningLimit: 1600,
  },
});
