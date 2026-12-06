import { Config } from '@remotion/cli/config';

Config.setVideoImageFormat('jpeg');
Config.setOverwriteOutput(true);
// WebGL for the Three.js scenes in headless Chrome.
Config.setChromiumOpenGlRenderer('angle');
// #21: the shared hero scene lives in ../app/src/hero and imports `three`; resolve it to this
// project's copy (same pinned 0.187.0), so the bundle holds one Three.js and needs no app install.
Config.overrideWebpackConfig((c) => ({
  ...c,
  resolve: { ...c.resolve, alias: { ...(c.resolve?.alias as object), three: require('node:path').resolve(process.cwd(), 'node_modules/three') } },
}));
