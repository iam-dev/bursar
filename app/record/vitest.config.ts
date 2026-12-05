import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

// Recorder (11.1, F1): runs the unchanged #10 inspector on a fresh local anvil fork with the #10
// fixtures (the inspector's own global setup) and writes the results the public page shows while
// #9 is deferred. Requires anvil, forge and BASE_RPC_URL, like the inspector tests.
export default defineConfig({
  resolve: { dedupe: ["viem"] },
  test: {
    root: fileURLToPath(new URL("..", import.meta.url)),
    include: ["record/record.test.ts"],
    globalSetup: [fileURLToPath(new URL("../../inspector/test/global-setup.ts", import.meta.url))],
    environment: "node",
    testTimeout: 300_000,
    hookTimeout: 600_000,
  },
});
