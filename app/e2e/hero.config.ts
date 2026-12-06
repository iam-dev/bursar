import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

// #57.5: front-page hero checks against the production build (`vite preview`); no chain, no RPC,
// so no global setup. Run after `npm run build`.
export default defineConfig({
  test: {
    root: fileURLToPath(new URL("..", import.meta.url)),
    include: ["e2e/hero.browser.ts"],
    environment: "node",
    testTimeout: 240_000,
    hookTimeout: 60_000,
  },
});
