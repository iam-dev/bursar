// Live inspection in the browser (spec 11.4, 11.5): checks the chain ID first, then runs the
// unchanged inspector, with a slow-RPC notice and an overall timeout. Only public RPC endpoints are
// configured (no key in the bundle).
import { inspect } from "../../inspector/src/inspect.js";
import type { Registration } from "../../inspector/src/registry.js";
import { type Eip1193, EvidenceError, httpRpc } from "../../inspector/src/rpc.js";
import type { RunOutcome, Runner } from "./outcome.js";

export const BASE_CHAIN_ID = "0x2105"; // 8453

export interface RunnerConfig {
  primary: { url: string; rpc?: Eip1193 };
  secondary?: { url: string; rpc?: Eip1193 };
  registry: readonly Registration[];
  slowMs?: number;
  timeoutMs?: number;
}

class Timeout extends Error {}

function withTimeout<T>(p: Promise<T>, ms: number): Promise<T> {
  let t: ReturnType<typeof setTimeout>;
  return Promise.race([p, new Promise<never>((_, reject) => (t = setTimeout(() => reject(new Timeout()), ms)))]).finally(() => clearTimeout(t));
}

const host = (url: string) => {
  try {
    return new URL(url).host;
  } catch {
    return url;
  }
};

export function createRunner(c: RunnerConfig): Runner {
  const timeoutMs = c.timeoutMs ?? 45_000;
  const primary = c.primary.rpc ?? httpRpc(c.primary.url, timeoutMs);
  const secondary = c.secondary ? (c.secondary.rpc ?? httpRpc(c.secondary.url, timeoutMs)) : undefined;
  return async (safe, hooks): Promise<RunOutcome> => {
    const slow = setTimeout(hooks.onSlow, c.slowMs ?? 8_000);
    try {
      const chainId = await withTimeout(primary.request({ method: "eth_chainId", params: [] }), timeoutMs);
      if (typeof chainId !== "string" || chainId.toLowerCase() !== BASE_CHAIN_ID) return { kind: "wrong-network", chainId: typeof chainId === "string" ? String(BigInt(chainId)) : "unreadable" };
      const result = await withTimeout(inspect({ rpc: primary, secondaryRpc: secondary, safe, registry: c.registry }), timeoutMs);
      return { kind: "result", result };
    } catch (e) {
      if (e instanceof Timeout) return { kind: "timeout", host: host(c.primary.url) };
      if (e instanceof EvidenceError) return { kind: "error", code: e.code, message: e.message };
      return { kind: "error", code: "rpc-error", message: e instanceof Error ? (e.message.split("\n")[0] ?? e.name) : String(e) };
    } finally {
      clearTimeout(slow);
    }
  };
}
