import { defineConfig } from "vitest/config";

// Unit tests (test/unit) need nothing else. The fork tests (test/fork) start a LOCAL anvil fork of
// Base at the pinned block with the inspector's own launcher (inspector/test/global-setup.ts:
// loopback, anvil_nodeInfo check, fixtures deployed with anvil's development accounts) and need
// anvil, forge and BASE_RPC_URL, like the inspector tests.
const fork = !process.argv.some((a) => a.startsWith("test/unit"));
export default defineConfig({
  resolve: { dedupe: ["viem"] },
  test: {
    include: ["test/**/*.test.ts"],
    // The agent run writes the committed transcript; it runs only through `npm run agent`.
    exclude: ["test/agent/**", "**/node_modules/**"],
    globalSetup: fork ? ["../inspector/test/global-setup.ts"] : [],
    environment: "node",
    testTimeout: 300_000,
    hookTimeout: 600_000,
    fileParallelism: false,
  },
});
