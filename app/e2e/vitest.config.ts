import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

// End-to-end (11.4, 11.6): a headless Chromium against the Vite dev server; live reads go to a fresh
// local anvil fork with the #10 fixtures (the inspector's own global setup, unchanged).
export default defineConfig({
  resolve: { dedupe: ["viem"] },
  test: {
    root: fileURLToPath(new URL("..", import.meta.url)),
    include: ["e2e/**/*.e2e.ts"],
    globalSetup: [fileURLToPath(new URL("../../inspector/test/global-setup.ts", import.meta.url))],
    environment: "node",
    testTimeout: 180_000,
    hookTimeout: 600_000,
    fileParallelism: false,
  },
});
