// #33 The Bursar MCP server: official SDK, exactly two read-only tools (spec 33, D4). The handlers
// are injected so the same server runs with the live-fork, recorded and unsupported paths (main.ts)
// or with stubs in tests. No tool sends, signs or broadcasts anything.
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { TOOL_DESCRIPTION_PREFIX } from "./common.js";

const address = z.string().regex(/^0x[0-9a-fA-F]{40}$/, "an address: 0x and 40 hex digits");
const hexData = z.string().regex(/^0x([0-9a-fA-F]{2})*$/, "hex data: 0x and an even number of hex digits");

export const inspectInput = { safe: address };
export const testActionInput = {
  safe: address,
  action: z.object({
    to: address,
    value: z.string().regex(/^[0-9]+$/, "a decimal integer in wei"),
    data: hexData,
    operation: z.number().int().min(0).max(255),
  }),
  agent: address.optional(),
  at: z.object({ blockNumber: z.string().regex(/^[0-9]+$/), blockHash: z.string().regex(/^0x[0-9a-fA-F]{64}$/) }).optional(),
};

export type InspectArgs = { safe: string };
export type TestActionArgs = {
  safe: string;
  action: { to: string; value: string; data: string; operation: number };
  agent?: string;
  at?: { blockNumber: string; blockHash: string };
};

export interface Handlers {
  inspect(a: InspectArgs): Promise<object>;
  testAction(a: TestActionArgs): Promise<object>;
}

const json = (x: object) => ({ content: [{ type: "text" as const, text: JSON.stringify(x, null, 2) }] });

export function createServer(h: Handlers): McpServer {
  const server = new McpServer({ name: "bursar", version: "0.1.0" });
  server.registerTool(
    "bursar_inspect",
    {
      title: "Inspect the agent's role",
      description: `${TOOL_DESCRIPTION_PREFIX} Inspects the Zodiac Roles role of one supported Safe and returns three separate results: configuration match, execution-test evidence, and overall role verification, with the role, block and evidence mode (live-fork, recorded or unsupported).`,
      inputSchema: inspectInput,
    },
    async (a) => json(await h.inspect(a)),
  );
  server.registerTool(
    "bursar_test_action",
    {
      title: "Test one proposed action",
      description: `${TOOL_DESCRIPTION_PREFIX} Simulates one exact proposed action (to, value, data, operation) from the role's agent through the Roles module, read-only, and returns authorized-in-simulation, rejected (decoded Roles error), inconclusive or unsupported, with the evidence mode and block. Never an authorization of the transaction.`,
      inputSchema: testActionInput,
    },
    async (a) => json(await h.testAction(a)),
  );
  return server;
}
