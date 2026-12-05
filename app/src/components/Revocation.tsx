// #13.4 The recorded revocation transition: BEFORE -> owner transaction -> AFTER, in plain words,
// with the transaction's checks and the records behind expands. Everything comes from the model.
import type { RevocationView } from "../model.js";
import { short } from "../model.js";
import { Record } from "./Controls.js";
import { Rows } from "./Evidence.js";

export function Revocation({ v }: { v: RevocationView }) {
  const t = v.transaction;
  return (
    <section className="revocation" data-testid="revocation">
      <h2>Revocation</h2>
      <p className="revocation-statement" data-testid="revocation-statement">
        <strong>{v.statement}</strong>
      </p>
      <ol className="revocation-steps">
        <li className={`tone-${v.before.overall.tone}`} data-testid="revocation-before">
          <strong>Before · block {v.before.block}</strong>
          <p>
            {v.before.overall.label}. The agent held the role. Authorized swap: {v.before.swap ? v.before.swap.outcome : "not run"}.
          </p>
          {v.before.swap?.record && (
            <details className="raw">
              <summary>Record</summary>
              <Record r={v.before.swap.record} />
            </details>
          )}
        </li>
        <li data-testid="revocation-transaction">
          <strong>Owner revokes the agent's membership · block {Number(t.blockNumber).toLocaleString("en-US")}</strong>
          <p>
            One owner transaction through the Safe, mined on the local fork (not on public Base): Roles <span className="mono">assignRoles(agent, [role], [false])</span>.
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
                ["Roles event", `AssignRoles(${t.assignRoles.module}, [${t.assignRoles.roleKeys.join(", ")}], [${t.assignRoles.memberOf.join(", ")}])`],
                ["Membership word", `${short(t.membershipWord.before)} before, ${short(t.membershipWord.after)} after`],
                ["Agent still an enabled module of Roles", t.agentModuleEnabledAfter ? "yes (membership removed, module access unchanged)" : "no"],
              ]}
            />
          </details>
        </li>
        <li className={`tone-${v.after.asExpected ? "match" : "unknown"}`} data-testid="revocation-after">
          <strong>After · block {v.after.block}</strong>
          <p>
            {v.after.overall.label}. The same swap: {v.after.swap ? `${v.after.swap.result.outcome} (${v.after.swap.cause})` : "not run"}.
          </p>
          {v.after.swap && (
            <details className="raw">
              <summary>Record</summary>
              <Record r={v.after.swap.record} />
            </details>
          )}
        </li>
      </ol>
      <p className="help" data-testid="revocation-invalidated">
        The earlier verification belongs to block {v.before.block} and does not carry over{v.invalidated.length ? `: ${v.invalidated.join("; ")}` : ""}.
      </p>
      <details className="raw">
        <summary>Unchanged by the revocation ({v.unchanged.length} compared)</summary>
        <p className="help">Equal before and after: {v.unchanged.join(", ")}. The allowance and the token approvals were not cancelled.</p>
      </details>
    </section>
  );
}
