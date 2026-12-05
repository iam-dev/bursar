// M1: an MCP client connects over stdio to the actual server process, lists exactly the two tools
// and calls both.
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

export async function connect(env: Record<string, string> = {}) {
  const transport = new StdioClientTransport({
    command: "node_modules/.bin/tsx",
    args: ["src/main.ts"],
    cwd: new URL("../..", import.meta.url).pathname,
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

describe("stdio MCP server (M1)", () => {
  let client: Client;
  beforeAll(async () => {
    client = await connect();
  });
  afterAll(async () => client?.close());

  it("lists exactly bursar_inspect and bursar_test_action, each saying Roles enforces", async () => {
    const { tools } = await client.listTools();
    expect(tools.map((t) => t.name).sort()).toEqual(["bursar_inspect", "bursar_test_action"]);
    for (const t of tools) {
      expect(t.description).toContain("Call before the agent signs any transaction from the Safe.");
      expect(t.description).toContain("Zodiac Roles enforces");
    }
  });

  it("calls both tools; every response has a mode", async () => {
    const safe = "0x0000000000000000000000000000000000000001";
    const a = body(await client.callTool({ name: "bursar_inspect", arguments: { safe } }));
    const b = body(await client.callTool({ name: "bursar_test_action", arguments: { safe, action: { to: safe, value: "0", data: "0x", operation: 0 } } }));
    for (const r of [a, b]) expect(["live-fork", "recorded", "unsupported"]).toContain(r.mode);
  });

  it("malformed input is refused by the schema, not answered", async () => {
    const r = await client.callTool({ name: "bursar_inspect", arguments: { safe: "not an address" } });
    expect(r.isError).toBe(true);
  });
});
