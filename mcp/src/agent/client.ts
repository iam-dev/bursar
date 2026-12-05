// The one actual MCP client connection: the SDK's stdio client transport spawning the Bursar
// server process. The agent passes the confirmed local-fork URL to the server through its
// environment (never through a tool argument).
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import type { Hex } from "viem";
import type { ActionInput, Tools } from "./decide.js";

const MCP_ROOT = new URL("../..", import.meta.url).pathname;

export async function connect(env: Record<string, string> = {}): Promise<Client> {
  const transport = new StdioClientTransport({
    command: `${MCP_ROOT}node_modules/.bin/tsx`,
    args: ["src/main.ts"],
    cwd: MCP_ROOT,
    env: { PATH: process.env.PATH ?? "", HOME: process.env.HOME ?? "", ...env },
    stderr: "pipe",
  });
  const client = new Client({ name: "bursar-demo-agent", version: "0.1.0" });
  await client.connect(transport);
  return client;
}

export function body(r: unknown): Record<string, any> {
  const c = (r as { content: { type: string; text: string }[] }).content;
  return JSON.parse(c[0]!.text);
}

export function mcpTools(client: Client): Tools {
  const opts = { timeout: 600_000 };
  return {
    inspect: async (safe: Hex) => body(await client.callTool({ name: "bursar_inspect", arguments: { safe } }, undefined, opts)),
    testAction: async (a: { safe: Hex; agent: Hex; action: ActionInput }) => body(await client.callTool({ name: "bursar_test_action", arguments: a }, undefined, opts)),
  };
}
