// #57.2: the recorded run as static evidence, readable without WebGL or animation. Every value is
// bound to mcp/evidence/agent-transcript-d65a7e4.json by test/evidence.test.tsx.

export const TRANSCRIPT_COMMIT = "af125207e5775a8d2aac11ccf82966f75b0ac1d1";
export const TRANSCRIPT_URL = `https://github.com/iam-dev/bursar/blob/${TRANSCRIPT_COMMIT}/mcp/evidence/agent-transcript-d65a7e4.json`;

export const EVIDENCE = {
  upstreamBlock: "65,890,000",
  executionBlock: "65,890,315",
  allowance: "0.05",
  rejected: "0.08",
  rejectedReason: "AllowanceExceeded",
  executed: "0.01",
  received: "15.485792",
  remaining: "0.04",
} as const;

export function EvidencePanel() {
  const e = EVIDENCE;
  return (
    <section className="recorded-evidence" aria-labelledby="evidence-title" data-testid="evidence">
      <h2 id="evidence-title">Recorded execution evidence</h2>
      <p className="help" data-testid="ev-provenance">
        Local fork of Base · upstream block {e.upstreamBlock} · swap executed in local-fork block {e.executionBlock}
      </p>
      <dl>
        <div>
          <dt>Delegated allowance</dt>
          <dd data-testid="ev-allowance"><span className="mono">{e.allowance}</span> WETH</dd>
        </div>
        <div>
          <dt>Rejected in simulation</dt>
          <dd className="ev-bad" data-testid="ev-rejected"><span className="mono">{e.rejected}</span> WETH</dd>
          <dd className="ev-note mono" data-testid="ev-reason">Roles: {e.rejectedReason}</dd>
        </div>
        <div>
          <dt>Executed revised swap</dt>
          <dd data-testid="ev-executed"><span className="mono">{e.executed}</span> WETH</dd>
          <dd className="ev-note">authorized in simulation, executed through Zodiac Roles</dd>
        </div>
        <div>
          <dt>Received by the Safe</dt>
          <dd className="ev-ok" data-testid="ev-received"><span className="mono">{e.received}</span> USDC</dd>
        </div>
        <div>
          <dt>Remaining allowance</dt>
          <dd data-testid="ev-remaining"><span className="mono">{e.remaining}</span> WETH</dd>
        </div>
      </dl>
      <p className="help">
        The agent then made no further trade: the Safe already held its target USDC balance. Recorded local-fork
        evidence, not a live verification. The agent decides with a deterministic rule, not a language model.{" "}
        <a className="link" href={TRANSCRIPT_URL} rel="noreferrer" data-testid="ev-transcript">View the recorded transcript ↗</a>
      </p>
    </section>
  );
}
