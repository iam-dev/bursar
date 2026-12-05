import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import type { Eip1193 } from "../../inspector/src/rpc.js";
import { App, validateAddress } from "../src/App.js";
import type { RunOutcome, Runner } from "../src/outcome.js";
import { RECORDED } from "../src/recorded.js";
import { createRunner } from "../src/run.js";

afterEach(cleanup);

const SAFE = "0x000000000000000000000000000000000000dEaD";
const fake = (handler: (method: string) => Promise<unknown>): Eip1193 => ({ request: ({ method }) => handler(method) });
const never = () => new Promise<never>(() => {});
const runnerWith = (rpc: Eip1193, extra: { slowMs?: number; timeoutMs?: number } = {}) => createRunner({ primary: { url: "https://rpc.example", rpc }, registry: [], ...extra });

const type = (v: string) => fireEvent.change(screen.getByLabelText("Safe address on Base"), { target: { value: v } });
const submit = () => fireEvent.click(screen.getByRole("button", { name: "Inspect role" }));

describe("address validation", () => {
  it("rejects malformed and wrong-checksum addresses, accepts lowercase and checksummed", () => {
    expect(validateAddress("0x1234")).toMatch(/40 hexadecimal/);
    expect(validateAddress("hello")).toMatch(/40 hexadecimal/);
    expect(validateAddress("0x000000000000000000000000000000000000DEAD")).toBeNull(); // all upper case: no checksum
    expect(validateAddress("0x000000000000000000000000000000000000dEAd")).toMatch(/checksum/);
    expect(validateAddress(SAFE)).toBeNull();
  });
  it("a bad address shows an inline message and sends nothing", async () => {
    let calls = 0;
    render(<App runner={async () => (calls++, { kind: "error", code: "x", message: "y" })} />);
    type("0x12");
    submit();
    expect(screen.getByRole("alert").textContent).toMatch(/40 hexadecimal/);
    expect(calls).toBe(0);
  });
});

describe("runner outcomes", () => {
  it("wrong network: chain ID is checked before inspecting", async () => {
    let other = 0;
    const out = await runnerWith(fake(async (m) => (m === "eth_chainId" ? "0x1" : (other++, null))))(SAFE, { onSlow: () => {} });
    expect(out).toEqual({ kind: "wrong-network", chainId: "1" });
    expect(other).toBe(0);
  });
  it("timeout: no result, the endpoint host named", async () => {
    expect(await runnerWith(fake(never), { timeoutMs: 50 })(SAFE, { onSlow: () => {} })).toEqual({ kind: "timeout", host: "rpc.example" });
  });
  it("slow RPC: the notice fires before the timeout", async () => {
    let slow = false;
    await runnerWith(fake(never), { slowMs: 10, timeoutMs: 60 })(SAFE, { onSlow: () => (slow = true) });
    expect(slow).toBe(true);
  });
  it("a refused endpoint (e.g. CORS) is an error, not a result", async () => {
    const out = await runnerWith(fake(async () => Promise.reject(new TypeError("Failed to fetch"))))(SAFE, { onSlow: () => {} });
    expect(out.kind).toBe("error");
  });
  it("an address outside the demonstration on Base is an unknown result", async () => {
    const out = await runnerWith(fake(async (m) => (m === "eth_chainId" ? "0x2105" : never())))(SAFE, { onSlow: () => {} });
    expect(out.kind).toBe("result");
    if (out.kind === "result") expect(out.result.result).toBe("unknown");
  });
});

describe("screen states", () => {
  const cases: [RunOutcome, RegExp][] = [
    [{ kind: "wrong-network", chainId: "1" }, /Wrong network/],
    [{ kind: "timeout", host: "rpc.example" }, /did not answer in time/],
    [{ kind: "error", code: "rpc-error", message: "Failed to fetch" }, /could not run/],
  ];
  for (const [out, title] of cases)
    it(`${out.kind}: a clear state and no result card`, async () => {
      render(<App runner={async () => out} />);
      type(SAFE);
      submit();
      await waitFor(() => expect(screen.getByTestId("problem").textContent).toMatch(title));
      expect(screen.queryByTestId("card-configuration")).toBeNull();
    });

  it("loading, then the slow notice", async () => {
    const runner: Runner = (_s, h) => (h.onSlow(), never());
    render(<App runner={runner} />);
    type(SAFE);
    submit();
    await waitFor(() => expect(screen.getByTestId("loading").textContent).toContain("slow"));
    expect((screen.getByRole("button", { name: "Inspect role" }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("an unknown live result shows the amber card", async () => {
    render(<App runner={async () => ({ kind: "result", result: RECORDED.find((r) => r.id === "unregistered")!.result })} />);
    type(SAFE);
    submit();
    await waitFor(() => expect(screen.getByTestId("card-configuration-label").textContent).toBe("Unknown"));
  });

  it("a late answer from a superseded request is ignored (F4)", async () => {
    let resolve!: (o: RunOutcome) => void;
    render(<App runner={() => new Promise((r) => (resolve = r))} />);
    type(SAFE);
    submit();
    fireEvent.click(screen.getByTestId("example-above-budget")); // the user moves on
    resolve({ kind: "result", result: RECORDED.find((r) => r.id === "demo")!.result });
    await new Promise((r) => setTimeout(r, 20));
    expect(screen.getByTestId("card-configuration-label").textContent).toBe("Permission mismatch");
  });

  it("changing the address clears the previous result (F4)", () => {
    render(<App />);
    fireEvent.click(screen.getByRole("button", { name: "Load example" }));
    expect(screen.getByTestId("card-configuration")).toBeTruthy();
    type(SAFE);
    expect(screen.queryByTestId("card-configuration")).toBeNull();
    expect(screen.queryByTestId("summary")).toBeNull();
  });

  it("the example button works without a runner (no RPC)", () => {
    render(<App />);
    fireEvent.click(screen.getByRole("button", { name: "Load example" }));
    expect(screen.getByTestId("card-configuration-label").textContent).toBe("Matches preset");
  });
});
