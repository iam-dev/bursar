import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

// The inspector (../inspector/src) is imported as source: one implementation, no copy. `dedupe`
// makes its `viem` import resolve to this app's copy, so the build needs only this package's deps.
export default defineConfig({
  plugins: [react()],
  resolve: { dedupe: ["viem"] },
  // Fixed port: the presentation's interactive demo step opens http://localhost:5173/ (fail, not move).
  server: { port: 5173, strictPort: true, fs: { allow: [".."] } },
  build: { sourcemap: false },
  test: {
    environment: "jsdom",
    include: ["test/**/*.test.{ts,tsx}"],
  },
});
