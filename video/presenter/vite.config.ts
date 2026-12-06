import path from 'node:path';
import { defineConfig } from 'vite';

// The presenter reuses the video's scenes (../src) in a Remotion Player.
export default defineConfig({
  root: __dirname,
  base: './',
  // #21: one Three.js for the video scenes and the shared hero in ../app/src/hero.
  resolve: { alias: { three: path.resolve(__dirname, '../node_modules/three') } },
  oxc: { jsx: { runtime: 'automatic' } },
  // 5174, so the Bursar app's own dev server can keep 5173 for the interactive demo step. strictPort: fail
  // rather than move to another port silently (F14).
  server: { port: 5174, strictPort: true, fs: { allow: ['..', '../..'] } },
  build: { outDir: '../out/presenter', emptyOutDir: true, chunkSizeWarningLimit: 4000 },
});
