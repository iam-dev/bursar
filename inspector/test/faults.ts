// Fault-injecting wrapper around a JSON-RPC client, for the regression cases on missing,
// malformed or inconsistent evidence (spec F1, F7).
import type { Eip1193 } from "../src/rpc.js";

export type Rule = (method: string, params: unknown[], call: () => Promise<unknown>, count: number) => Promise<unknown>;

export function withFault(rpc: Eip1193, rule: Rule): Eip1193 {
  const counts = new Map<string, number>();
  return {
    request: async ({ method, params = [] }) => {
      const n = (counts.get(method) ?? 0) + 1;
      counts.set(method, n);
      return rule(method, params, () => rpc.request({ method, params }), n);
    },
  };
}
