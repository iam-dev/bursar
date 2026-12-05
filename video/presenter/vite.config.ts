import { defineConfig } from 'vite';

// The presenter reuses the video's scenes (../src) in a Remotion Player.
export default defineConfig({
  root: __dirname,
  base: './',
  oxc: { jsx: { runtime: 'automatic' } },
  server: { fs: { allow: ['..', '../..'] } },
  build: { outDir: '../out/presenter', emptyOutDir: true, chunkSizeWarningLimit: 4000 },
});
