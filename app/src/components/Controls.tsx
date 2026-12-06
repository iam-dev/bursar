// #12.4 The named controls: plain words first, the classifier's record behind an expand (F5).
// Outcome, tone and cause come from the model; the record is shown as written.
import type { ControlRecord } from "../execution.js";
import type { ControlView } from "../model.js";
import { Rows } from "./Evidence.js";

function infoWord(r: ControlRecord): string | null {
  const a = r.decoded.args?.[1];
  return a === undefined ? null : `0x${BigInt(a).toString(16).padStart(64, "0")}`;
}

export function Record({ r }: { r: ControlRecord }) {
  return (
    <Rows
      omitEmpty
      rows={[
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
        ["Info argument", r.decoded.status ? infoWord(r) : null],
        ["Outcome", r.outcome],
        ["Cause", r.cause],
      ]}
    />
  );
}

export function Controls({ controls }: { controls: ControlView[] }) {
  return (
    <section className="controls" data-testid="controls">
      <h2>What the agent tried</h2>
      <ul>
        {controls.map((c) => (
          <li key={c.id} className={`control tone-${c.tone}`} data-testid={`control-${c.id}`} data-outcome={c.outcome}>
            <div className="control-head">
              <strong>{c.label}</strong>
              <span className="control-outcome" data-testid={`control-${c.id}-outcome`}>
                {c.outcome}
              </span>
            </div>
            <p className="help">
              {c.record ? `${sentence(c.record.scenario)} ` : ""}Expected: {c.expected}. {sentence(c.cause)}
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

/** Display only (#16): start with a capital and end with a full stop; the recorded text is unchanged. */
export function sentence(t: string): string {
  if (!t) return t;
  const s = `${t[0]!.toUpperCase()}${t.slice(1)}`;
  return /[.!?]$/.test(s) ? s : `${s}.`;
}
