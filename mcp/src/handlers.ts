// Chooses the evidence mode from the environment once, at start (spec 33, D3/F5). A configured
// fork that fails the local-fork checks makes every answer unsupported: never a silent fallback to
// recorded evidence.
import { unsupported } from "./common.js";
import { checkFork } from "./fork.js";
import { testActionLive, testActionRecorded } from "./action-tool.js";
import { inspectLive, inspectRecorded } from "./inspect-tool.js";
import type { Handlers } from "./server.js";

export async function handlersFromEnvironment(env: NodeJS.ProcessEnv): Promise<Handlers> {
  const url = env.BURSAR_MCP_FORK_RPC;
  if (url) {
    const c = await checkFork(url);
    if (!c.ok) return { inspect: async () => unsupported(c.reason), testAction: async () => unsupported(c.reason) };
    const fork = c.fork;
    return {
      inspect: (a) => inspectLive(fork, a.safe),
      testAction: (a) => testActionLive(fork, a),
    };
  }
  return {
    inspect: async (a) => inspectRecorded(a.safe),
    testAction: async (a) => testActionRecorded(a),
  };
}
