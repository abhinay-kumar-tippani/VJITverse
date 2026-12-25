import { defineConfig } from 'vite';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const appRoot = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  root: appRoot,
  base: process.env.VITE_BASE || './',
  publicDir: path.join(appRoot, 'public'),
  server: {
    fs: {
      strict: true,
      allow: [appRoot],
    },
    port: 5173,
  },
  preview: {
    port: 4173,
  },
  build: {
    outDir: path.join(appRoot, 'dist'),
    emptyOutDir: true,
    assetsInlineLimit: 0,
    chunkSizeWarningLimit: 900,
  },
});
