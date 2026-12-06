import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { PUBLIC_REGISTRY, parseLocalRegistry } from "../../inspector/src/registry.js";
import { Site } from "./Site.js";
import { createRunner } from "./run.js";
import "./styles.css";

// Public build: live reads of Base through two public endpoints (decision 6), public registry only.
// Both must answer eth_getLogs over 1,000 blocks from a browser origin; mainnet.base.org refuses
// eth_getLogs, so it is not a default (#9.7, app/scripts/probe-rpc.mjs, 6 Dec 2026).
const PRIMARY = import.meta.env.VITE_BURSAR_RPC_PRIMARY ?? "https://base-rpc.publicnode.com";
const SECONDARY = import.meta.env.VITE_BURSAR_RPC_SECONDARY ?? "https://base.gateway.tenderly.co";

declare global {
  interface Window {
    /** Development only (`vite dev`): a loopback anvil fork and its fixture registry, set by e2e tests. */
    __BURSAR_DEV__?: { rpcUrl: string; registry: unknown };
  }
}

function runnerAndLabel() {
  if (import.meta.env.DEV && window.__BURSAR_DEV__) {
    const dev = window.__BURSAR_DEV__;
    if (!/^http:\/\/127\.0\.0\.1:\d+$/.test(dev.rpcUrl)) throw new Error("development RPC must be a loopback URL");
    return { runner: createRunner({ primary: { url: dev.rpcUrl }, registry: parseLocalRegistry(dev.registry) }), label: "Development: live reads of a local anvil fork of Base." };
  }
  return { runner: createRunner({ primary: { url: PRIMARY }, secondary: { url: SECONDARY }, registry: PUBLIC_REGISTRY }), label: undefined };
}

const { runner, label } = runnerAndLabel();

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <Site runner={runner} liveLabel={label} />
  </StrictMode>,
);
