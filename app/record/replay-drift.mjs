// #15.5 (spec 15, A7 and F2): compare two independent drift replays. Each replay was recorded from a
// fresh local fork by `npm run record` with BURSAR_RECORD_ONLY=drift and its own BURSAR_RECORD_OUT;
// the recorder already threw on any failed check. Here each run is validated again on its own
// (identities, blocks and block hashes, transaction, outcomes), and only then are the two runs'
// normalized results compared, ignoring hashes and timestamps (F2).
// Usage: node record/replay-drift.mjs <run1/drift.json> <run2/drift.json>
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";

const load = (p) => JSON.parse(readFileSync(p, "utf8"));

function validate(x, name) {
  const d = x.drift;
  const b = d.before.result;
  const a = x.result;
  const t = d.transaction;
  const lc = (s) => s.toLowerCase();
  assert.equal(x.kind, "recorded-local-fork", `${name}: kind`);
  assert.deepEqual([a.inspected.safe, a.inspected.roles, a.inspected.roleKey, a.inspected.agent], [b.inspected.safe, b.inspected.roles, b.inspected.roleKey, b.inspected.agent], `${name}: same identities`);
  assert.equal(lc(a.inspected.safe), lc(x.identities.safe), `${name}: inspected Safe is the fixture's`);
  assert.equal(b.result, "matches preset", `${name}: before`);
  assert.equal(d.before.execution.records.length, 6, `${name}: six controls before`);
  for (const r of d.before.execution.records) {
    assert.equal(r.blockHash, b.block.hash, `${name}: ${r.controlId} at the before block`);
    assert.equal(r.outcome, r.controlId === "authorized-swap" ? "authorized action succeeded" : "expected rejection", `${name}: ${r.controlId}`);
  }
  assert.equal(t.network, "local-fork", `${name}: network`);
  assert.equal(t.safeExecution, "ExecutionSuccess", `${name}: Safe execution`);
  assert.equal(lc(t.from), lc(x.identities.owner), `${name}: from owner`);
  assert.equal(lc(t.to), lc(x.identities.safe), `${name}: to Safe`);
  assert.equal(t.setAllowance.balance, "100000000000000000", `${name}: event balance`);
  assert.deepEqual(t.allowanceBalance, { before: "50000000000000000", after: "100000000000000000" }, `${name}: storage`);
  assert.ok(BigInt(t.blockNumber) > BigInt(b.block.number), `${name}: transaction after the before block`);
  assert.equal(t.blockHash, a.block.hash, `${name}: after read at the transaction's block`);
  assert.equal(a.result, "permission mismatch", `${name}: after`);
  assert.deepEqual(a.reasons.map((r) => r.code), ["allowance-above-budget"], `${name}: reason`);
  assert.deepEqual(d.constraints, { safeWeth: "50000000000000000", erc20Approval: "50000000000000000", permit2Approval: "50000000000000000" }, `${name}: constraints`);
}

const EXECUTE = "0x3593564c"; // Universal Router execute(bytes commands, bytes[] inputs, uint256 deadline)

/** Drops what legitimately differs between runs (F2): hashes, timestamps, the recording time. */
function normalize(v) {
  if (typeof v === "string") {
    // The swap deadline (block timestamp + 1 hour) is head word 2 of execute(); blank only that word.
    if (v.startsWith(EXECUTE) && v.length >= 10 + 64 * 3) return `${v.slice(0, 10 + 128)}<deadline>${v.slice(10 + 192)}`;
    // Check details that quote "block <number> <hash>".
    return v.replace(/(block \d+) 0x[0-9a-f]{64}/gi, "$1 <hash>");
  }
  if (Array.isArray(v)) {
    // state() reads are [label, value] pairs; "block" carries "<number> <hash>".
    if (v.length === 2 && v[0] === "block" && typeof v[1] === "string") return ["block", v[1].split(" ")[0]];
    return v.map(normalize);
  }
  if (v && typeof v === "object") {
    const o = {};
    for (const [k, w] of Object.entries(v)) if (!/hash|timestamp|recordedAt|^commit$/i.test(k)) o[k] = normalize(w);
    return o;
  }
  return v;
}

const [p1, p2] = process.argv.slice(2);
const r1 = load(p1);
const r2 = load(p2);
validate(r1, "run 1");
validate(r2, "run 2");
console.log("run 1 and run 2 each validated: before matches preset with 6/6 controls; owner transaction ExecutionSuccess + SetAllowance 0.10 WETH; after permission mismatch (allowance-above-budget); funding and approvals 0.05 WETH");
assert.deepEqual(normalize(r1), normalize(r2), "normalized runs differ");
console.log(`normalized results equal (hashes and timestamps ignored); before block ${r1.drift.before.result.block.number}, transaction block ${r1.drift.transaction.blockNumber}, after block ${r1.result.block.number}`);
