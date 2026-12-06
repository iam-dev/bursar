import type { InspectionResult } from "../../../inspector/src/types.js";

const statusText = { pass: "passed", fail: "failed", unknown: "unknown" } as const;

/** Key-value rows; empty values read "unknown", or are left out with `omitEmpty`. */
export function Rows({ rows, omitEmpty = false }: { rows: [string, string | null | undefined][]; omitEmpty?: boolean }) {
  return (
    <dl className="kv">
      {rows.filter(([, v]) => !omitEmpty || (v !== null && v !== undefined && v !== "")).map(([k, v]) => (
        <div key={k}>
          <dt>{k}</dt>
          <dd className="mono">{v ?? "unknown"}</dd>
        </div>
      ))}
    </dl>
  );
}

export function Evidence({ r }: { r: InspectionResult }) {
  const o = r.operationalState;
  const a = o.storedAllowance;
  return (
    <details className="evidence" data-testid="evidence">
      <summary>
        Evidence and scope: {r.checks.length} checks, {r.reasons.length} {r.reasons.length === 1 ? "reason" : "reasons"}, {r.warnings.length} {r.warnings.length === 1 ? "warning" : "warnings"}
      </summary>
      <h4>Inspected</h4>
      <Rows
        rows={[
          ["Safe", r.inspected.safe],
          ["Roles module", r.inspected.roles],
          ["Role key", r.inspected.roleKey],
          ["Agent", r.inspected.agent],
          ["Owner", r.inspected.owner],
          ["Block", r.block ? `${r.block.number} (${r.block.hash})` : null],
        ]}
      />
      <h4>Checks</h4>
      <ul className="checks">
        {r.checks.map((c) => (
          <li key={c.id} className={`check check-${c.status}`}>
            <span className="check-status">{statusText[c.status]}</span> <strong>{c.label}</strong>
            <span className="check-detail">{c.detail}</span>
          </li>
        ))}
      </ul>
      {r.reasons.length > 0 && (
        <>
          <h4>Reasons</h4>
          <ul>
            {r.reasons.map((x, i) => (
              <li key={i}>
                <span className="mono">{x.code}</span> ({x.severity}, check {x.check}): {x.message}
              </li>
            ))}
          </ul>
        </>
      )}
      {r.warnings.length > 0 && (
        <>
          <h4>Warnings</h4>
          <ul>
            {r.warnings.map((w, i) => (
              <li key={i}>
                <span className="mono">{w.code}</span>: {w.message}
              </li>
            ))}
          </ul>
        </>
      )}
      <h4>Operational state (shown, not part of the match)</h4>
      <Rows
        rows={[
          ["Stored allowance balance (wei)", a?.balanceWei],
          ["Refill / max refill / period", a ? `${a.refillWei} / ${a.maxRefillWei} / ${a.period}` : null],
          ["Effective allowance (wei)", o.effectiveAllowanceWei],
          ["WETH approval to Permit2 (wei)", o.erc20ApprovalWei],
          ["Permit2 approval to the router (wei)", o.permit2ApprovalWei],
          ["Permit2 expiry", o.permit2Expiration ? `${o.permit2Expiration}${o.permit2Expired ? " (expired)" : ""}` : null],
          ["Safe WETH (wei) / USDC (units)", o.safeWethWei !== null ? `${o.safeWethWei} / ${o.safeUsdcUnits}` : null],
        ]}
      />
      {r.otherRoles.length > 0 && (
        <>
          <h4>Other roles (outside the verified scope)</h4>
          <ul>
            {r.otherRoles.map((x) => (
              <li key={x.roleKey} className="mono">
                {x.roleKey}: {x.members.length} member(s), {x.targets.length} target(s), {x.scopedFunctions} scoped function(s)
              </li>
            ))}
          </ul>
        </>
      )}
      <h4>Scope of the claim</h4>
      {(
        [
          ["Included", r.scopeOfClaim.included],
          ["Not included", r.scopeOfClaim.excluded],
          ["Assumptions", r.scopeOfClaim.assumptions],
          ["Limitations", r.scopeOfClaim.limitations],
        ] as const
      ).map(([t, list]) => (
        <div key={t}>
          <h5>{t}</h5>
          <ul>
            {list.map((x, i) => (
              <li key={i}>{x}</li>
            ))}
          </ul>
        </div>
      ))}
      <details className="raw">
        <summary>Raw inspector output (schema v{r.schemaVersion})</summary>
        <pre className="mono">{JSON.stringify(r, null, 2)}</pre>
      </details>
    </details>
  );
}
