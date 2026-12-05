// #15.4 The recorded permission-drift transition: BEFORE -> owner transaction -> AFTER, in plain
// words, with the transaction's checks behind an expand. Everything comes from the model.
import type { DriftView } from "../model.js";
import { short } from "../model.js";
import { Rows } from "./Evidence.js";

export function Drift({ v }: { v: DriftView }) {
  const t = v.transaction;
  const e = t.setAllowance;
  return (
    <section className="revocation drift" data-testid="drift">
      <h2>Permission drift</h2>
      <p className="revocation-statement" data-testid="drift-statement">
        <strong>{v.statement}</strong>
      </p>
      <ol className="revocation-steps">
        <li className={`tone-${v.before.overall.tone}`} data-testid="drift-before">
          <strong>Before · block {v.before.block}</strong>
          <p>
            {v.before.overall.label}. Configuration matches the preset; role allowance {v.before.allowance}.
          </p>
        </li>
        <li data-testid="drift-transaction">
          <strong>Owner raises the role's allowance · block {Number(t.blockNumber).toLocaleString("en-US")}</strong>
          <p>
            One owner transaction through the Safe, mined on the local fork (not on public Base): Roles <span className="mono">setAllowance(key, 0.10 WETH, 0, 0, 0, 0)</span>.
          </p>
          <details className="raw">
            <summary>Transaction</summary>
            <Rows
              rows={[
                ["Network", "local fork of Base (recorded); not a public Base transaction"],
                ["Transaction", t.hash],
                ["Block", `${t.blockNumber} (${t.blockHash})`],
                ["From (owner) / to (Safe)", `${t.from} / ${t.to}`],
                ["Safe execution", t.safeExecution],
                ["Roles event", `SetAllowance(${short(e.allowanceKey)}, balance ${e.balance}, maxRefill ${e.maxRefill}, refill ${e.refill}, period ${e.period})`],
                ["Allowance balance (wei)", `${t.allowanceBalance.before} before, ${t.allowanceBalance.after} after`],
              ]}
            />
          </details>
        </li>
        <li className={`tone-${v.after.overall.tone}`} data-testid="drift-after">
          <strong>After · block {v.after.block}</strong>
          <p>
            {v.after.overall.label}. Permission mismatch: role allowance {v.after.allowance}, above the preset's budget ({v.after.reasons.join(", ")}).
          </p>
        </li>
      </ol>
      <p className="help" data-testid="drift-constraint">
        {v.constraint}
      </p>
      <p className="help" data-testid="drift-invalidated">
        The earlier verification belongs to block {v.before.block} and does not carry over{v.invalidated.length ? `: ${v.invalidated.join("; ")}` : ""}.
      </p>
      <details className="raw">
        <summary>Unchanged by the transaction ({v.unchanged.length} compared)</summary>
        <p className="help">Equal before and after: {v.unchanged.join(", ")}. Nonces, gas balances, block metadata and the allowance record's timestamp may change and were not compared.</p>
      </details>
    </section>
  );
}
