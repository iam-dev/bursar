import { defineConfig } from "vitest/config";

// #14 demonstration run (npm run agent): a fresh LOCAL anvil fork of Base at the pinned block with
// the fixtures (the inspector's launcher), the Bursar MCP server over stdio, and the agent.
export default defineConfig({
  resolve: { dedupe: ["viem"] },
  test: {
    include: ["test/agent/*.test.ts"],
    globalSetup: ["../inspector/test/global-setup.ts"],
    environment: "node",
    testTimeout: 900_000,
    hookTimeout: 600_000,
  },
});
