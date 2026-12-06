// #9.8: fetchLogs retries a chunk only on a rate-limit signal, and every retried answer passes the
// same checks as a first answer.
import { HttpRequestError, LimitExceededRpcError, RpcRequestError } from "viem";
import { describe, expect, it } from "vitest";
import { fetchLogs } from "../../src/history.js";
import type { Eip1193 } from "../../src/rpc.js";

const ROLES = "0x13068210Fd608720C0134B4Ff25880Ed75456343";
const HASH = `0x${"ab".repeat(32)}` as const;
const noWait = async () => {};

const http429 = () => new HttpRequestError({ url: "https://rpc.example", status: 429, details: "rate limit exceeded" });
const limit32005 = () => new LimitExceededRpcError(new RpcRequestError({ body: {}, url: "https://rpc.example", error: { code: -32005, message: "limit" } }));

/** Answers eth_getLogs from a queue of results; an Error in the queue is thrown. */
function scripted(queue: (unknown[] | Error)[]) {
  const calls: unknown[] = [];
  const rpc: Eip1193 = {
    async request({ method, params }) {
      calls.push(params);
      if (method !== "eth_getLogs") throw new Error(`unexpected ${method}`);
      const next = queue.shift();
      if (next === undefined) throw new Error("queue empty");
      if (next instanceof Error) throw next;
      return next;
    },
  };
  return { rpc, calls };
}

describe("fetchLogs rate-limit retry (#9.8)", () => {
  it("retries a chunk after HTTP 429 and after JSON-RPC -32005, then continues", async () => {
    const { rpc, calls } = scripted([http429(), limit32005(), [], []]);
    const logs = await fetchLogs(rpc, ROLES, 0n, 1999n, HASH, 1000n, noWait);
    expect(logs).toEqual([]);
    expect(calls).toHaveLength(4); // chunk 1 three times, chunk 2 once
    expect(calls[0]).toEqual(calls[2]); // the retry asks for the same range
  });

  it("gives up after three retries and reports the rate limit", async () => {
    const { rpc, calls } = scripted([http429(), http429(), http429(), http429()]);
    await expect(fetchLogs(rpc, ROLES, 0n, 999n, HASH, 1000n, noWait)).rejects.toMatchObject({ code: "rpc-error" });
    expect(calls).toHaveLength(4);
  });

  it("does not retry any other error", async () => {
    const { rpc, calls } = scripted([new HttpRequestError({ url: "https://rpc.example", status: 500 }), []]);
    await expect(fetchLogs(rpc, ROLES, 0n, 999n, HASH, 1000n, noWait)).rejects.toMatchObject({ code: "rpc-error" });
    expect(calls).toHaveLength(1);
  });

  it("checks a retried answer like a first answer", async () => {
    const outside = { address: ROLES, blockNumber: "0x7d0", blockHash: HASH, logIndex: "0x0", transactionHash: HASH, topics: [HASH], data: "0x" };
    const { rpc } = scripted([http429(), [outside]]);
    await expect(fetchLogs(rpc, ROLES, 0n, 999n, HASH, 1000n, noWait)).rejects.toMatchObject({ code: "history-inconsistent" });
  });

  it("waits 0.5, 1 and 2 seconds between attempts", async () => {
    const waits: number[] = [];
    const { rpc } = scripted([http429(), http429(), http429(), []]);
    await fetchLogs(rpc, ROLES, 0n, 999n, HASH, 1000n, async (ms) => void waits.push(ms));
    expect(waits).toEqual([500, 1000, 2000]);
  });
});
