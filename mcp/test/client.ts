// The one MCP client connection used by the tests and the agent: the SDK's stdio client transport,
// spawning the actual server process.
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";

export async function connect(env: Record<string, string> = {}) {
  const transport = new StdioClientTransport({
    command: "node_modules/.bin/tsx",
    args: ["src/main.ts"],
    cwd: new URL("..", import.meta.url).pathname,
    env: { PATH: process.env.PATH ?? "", HOME: process.env.HOME ?? "", ...env },
    stderr: "pipe",
  });
  const client = new Client({ name: "bursar-test-client", version: "0.0.0" });
  await client.connect(transport);
  return client;
}

export function body(r: unknown): Record<string, unknown> {
  const c = (r as { content: { type: string; text: string }[] }).content;
  return JSON.parse(c[0]!.text);
}

