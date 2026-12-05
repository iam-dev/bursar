// Chooses the evidence mode from the environment once, at start (spec 33, D3/F5).
import { unsupported } from "./common.js";
import type { Handlers } from "./server.js";

export async function handlersFromEnvironment(_env: NodeJS.ProcessEnv): Promise<Handlers> {
  return {
    inspect: async () => unsupported("not available in this build"),
    testAction: async () => unsupported("not available in this build"),
  };
}
