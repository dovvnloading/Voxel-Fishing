import { defineConfig } from 'vite';
import { fileURLToPath } from 'node:url';
import { versionPublicAssets } from './scripts/public-assets.mjs';

export default defineConfig(({ command }) => ({
  base: './',
  ...versionPublicAssets(fileURLToPath(new URL('./public/', import.meta.url)), command),
  build: {
    target: 'es2022',
    chunkSizeWarningLimit: 800,
    manifest: true,
    copyPublicDir: false,
    // Vite 8 uses Rolldown's output options (the Rollup-compatible config).
    // Keep the core ahead of the addons group so its shared dependencies
    // cannot be absorbed into the postprocessing chunk.
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            { name: 'lighting', test: /[\\/]src[\\/](?:baked-light|light-field)\.js$/, priority: 1 },
            // The wind field and wildlife share geometry and run from the first frame.
            { name: 'lake-life', test: /[\\/]src[\\/]world[\\/](?:motion|loons|voxel-parts)\.js$/, priority: 1 },
            { name: 'fish-model', test: /[\\/]src[\\/]fish-(?:model|skin)\.js$/, priority: 1 },
            { name: 'three-core', test: /[\\/]node_modules[\\/]three[\\/](?:build|src)[\\/]/, priority: 2 },
            { name: 'three-addons', test: /[\\/]node_modules[\\/]three[\\/](?:examples[\\/]jsm|addons)[\\/]/, priority: 1 },
          ],
        },
      },
    },
  },
  server: { host: '0.0.0.0' },
}));
