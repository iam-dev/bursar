// #12.4 The named controls: plain words first, the classifier's record behind an expand (F5).
// Everything shown comes from the record; nothing is re-derived here.
import type { ControlRecord } from "../execution.js";
import type { ControlView } from "../model.js";

const plain: Record<string, string> = {
  "authorized-swap": "Swap 0.01 WETH for USDC to the Safe, inside the role",
  transfer: "Send WETH from the Safe to the agent",
  "changed-recipient": "The same swap, paying the agent instead of the Safe",
  "over-allowance": "The same swap for the remaining allowance plus 1 wei",
  approve: "Raise the Safe's WETH approval to the maximum",
  "unapproved-token": "The same swap with cbBTC as the input token",
};

const tone = (c: ControlView) => (c.asExpected ? "match" : c.outcome === "unexpected success" ? "mismatch" : "unknown");

function infoWord(r: ControlRecord): string | null {
  const a = r.decoded.args?.[1];
  return a === undefined ? null : `0x${BigInt(a).toString(16).padStart(64, "0")}`;
}

function Record({ r }: { r: ControlRecord }) {
  const rows: [string, string | undefined | null][] = [
    ["Scenario", r.scenario],
    ["Chain / fork block", `${r.chainId} (node reported ${r.observedChainId}) / forked at ${r.forkBlock}`],
    ["Simulation block", `${r.simulationBlock} (${r.blockHash})`],
    ["Caller (agent)", r.caller],
    ["Safe / Roles module", `${r.safe} / ${r.roles}`],
    ["Role key", r.roleKey],
    ["Target", r.target],
    ["Operation / value", `${r.operation} / ${r.value}`],
    ["Calldata", r.calldata],
    ["Expected", r.expected],
    ["Expected allowance key", r.expectedInfo],
    ["Baseline / changed field", r.baselineId ? `${r.baselineId} / ${r.changedField}` : "none"],
    ["Raw result", r.rawResult],
    ["Layer", r.enforcementLayer],
    ["Decoded", r.decoded.present ? `${r.decoded.error ?? ""}${r.decoded.status ? `(${r.decoded.status})` : ""}, ${r.decoded.where ?? ""}` : "nothing decoded"],
    ["Info argument", r.decoded.status ? infoWord(r) : undefined],
    ["Outcome", r.outcome],
    ["Cause", r.cause],
  ];
  return (
    <dl className="kv">
      {rows
        .filter(([, v]) => v !== undefined && v !== null && v !== "")
        .map(([k, v]) => (
          <div key={k}>
            <dt>{k}</dt>
            <dd className="mono">{v}</dd>
          </div>
        ))}
    </dl>
  );
}

export function Controls({ controls }: { controls: ControlView[] }) {
  return (
    <section className="controls" data-testid="controls">
      <h2>What the agent tried</h2>
      <ul>
        {controls.map((c) => (
          <li key={c.id} className={`control tone-${tone(c)}`} data-testid={`control-${c.id}`} data-outcome={c.outcome}>
            <div className="control-head">
              <strong>{c.label}</strong>
              <span className="control-outcome" data-testid={`control-${c.id}-outcome`}>
                {c.outcome}
              </span>
            </div>
            <p className="help">
              {plain[c.id]}. Expected: {c.expected}. {c.cause}
            </p>
            {c.record && (
              <details className="raw">
                <summary>Record</summary>
                <Record r={c.record} />
              </details>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
