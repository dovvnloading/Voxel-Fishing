import { defineConfig } from 'vite';

export default defineConfig({
  base: './',
  build: {
    target: 'es2022',
    chunkSizeWarningLimit: 800,
    manifest: true,
    // Vite 8 uses Rolldown's output options (the Rollup-compatible config).
    // Keep the core ahead of the addons group so its shared dependencies
    // cannot be absorbed into the postprocessing chunk.
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            { name: 'three-core', test: /[\\/]node_modules[\\/]three[\\/](?:build|src)[\\/]/, priority: 2 },
            { name: 'three-addons', test: /[\\/]node_modules[\\/]three[\\/](?:examples[\\/]jsm|addons)[\\/]/, priority: 1 },
          ],
        },
      },
    },
  },
  server: { host: '0.0.0.0' },
});
