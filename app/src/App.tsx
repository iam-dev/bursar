import { useRef, useState } from "react";
import { isAddress } from "viem";
import { Evidence } from "./components/Evidence.js";
import { ResultCard } from "./components/ResultCard.js";
import { type ScreenModel, buildModel } from "./model.js";
import type { Runner } from "./outcome.js";
import { Controls } from "./components/Controls.js";
import { Drift } from "./components/Drift.js";
import { Revocation } from "./components/Revocation.js";
import { EXAMPLE, RECORDED, type RecordedInspection } from "./recorded.js";

type View =
  | { kind: "idle" }
  | { kind: "invalid"; message: string }
  | { kind: "loading"; slow: boolean }
  | { kind: "problem"; title: string; message: string; retry: boolean }
  | { kind: "result"; model: ScreenModel };

export function validateAddress(v: string): string | null {
  const s = v.trim();
  if (!/^0x[0-9a-fA-F]{40}$/.test(s)) return "Enter a Safe address: 0x followed by 40 hexadecimal characters.";
  const body = s.slice(2);
  const singleCase = body === body.toLowerCase() || body === body.toUpperCase(); // no checksum to check
  if (!singleCase && !isAddress(s)) return "This address has mixed case but its checksum is wrong. Check it for a typing error.";
  return null;
}

export function App({ runner, liveLabel, start }: { runner?: Runner; liveLabel?: string; start?: RecordedInspection }) {
  // `start` (#55): the front page's "Explore the recorded demo" opens the inspector with this example shown.
  const [address, setAddress] = useState(start ? start.result.inspected.safe : "");
  const [view, setView] = useState<View>(() => (start ? { kind: "result", model: buildModel(start.result, start, start.execution ?? null) } : { kind: "idle" }));
  // Each request gets a number; an answer is shown only if no newer request or example replaced it (F4).
  const current = useRef(0);

  const showRecorded = (rec: RecordedInspection) => {
    current.current++;
    setAddress(rec.result.inspected.safe);
    setView({ kind: "result", model: buildModel(rec.result, rec, rec.execution ?? null) });
  };

  const inspect = async () => {
    const id = ++current.current;
    const problem = validateAddress(address);
    if (problem) return setView({ kind: "invalid", message: problem });
    if (!runner) return setView({ kind: "problem", title: "Live reads are not available in this build", message: "Use the recorded example below.", retry: false });
    setView({ kind: "loading", slow: false });
    const out = await runner(address.trim() as `0x${string}`, { onSlow: () => id === current.current && setView({ kind: "loading", slow: true }) });
    if (id !== current.current) return; // superseded: ignore the late answer
    if (out.kind === "result") setView({ kind: "result", model: buildModel(out.result, null) });
    else if (out.kind === "wrong-network") setView({ kind: "problem", title: "Wrong network", message: `The RPC endpoint is not Base (chain ID ${out.chainId}). Nothing was inspected.`, retry: false });
    else if (out.kind === "timeout") setView({ kind: "problem", title: "The RPC endpoint did not answer in time", message: `${out.host} timed out. No result is shown; nothing was established.`, retry: true });
    else setView({ kind: "problem", title: "The inspection could not run", message: `${out.code}: ${out.message}. No result is shown; nothing was established.`, retry: true });
  };

  const onAddressChange = (v: string) => {
    setAddress(v);
    if (view.kind !== "idle") {
      current.current++; // a new address clears earlier results and supersedes a pending request (F4)
      setView({ kind: "idle" });
    }
  };

  const model = view.kind === "result" ? view.model : null;
  return (
    <div className="page">
      <header className="top">
        <div>
          <p className="wordmark"><a href="#/" className="home-link">Bursar</a></p>
          <p className="tagline">Know what your agent can do with your treasury.</p>
        </div>
        {model && (
          <p className={`source source-${model.source.kind}`} data-testid="source" title={model.source.detail}>
            {model.source.label}
          </p>
        )}
      </header>

      <main>
        <form
          className="lookup"
          onSubmit={(e) => {
            e.preventDefault();
            void inspect();
          }}
        >
          <label htmlFor="safe">Safe address on Base</label>
          <div className="lookup-row">
            <input id="safe" name="safe" className="mono" autoComplete="off" spellCheck={false} placeholder="0x…" value={address} onChange={(e) => onAddressChange(e.target.value)} aria-invalid={view.kind === "invalid"} aria-describedby="safe-help" />
            <button type="submit" disabled={view.kind === "loading"}>
              Inspect role
            </button>
            <button type="button" className="secondary" onClick={() => showRecorded(EXAMPLE)}>
              Load example
            </button>
          </div>
          <p id="safe-help" className={view.kind === "invalid" ? "help error" : "help"} role={view.kind === "invalid" ? "alert" : undefined}>
            {view.kind === "invalid" ? view.message : liveLabel ?? "Reads the Safe's Zodiac Roles configuration at one block. Nothing is signed or sent."}
          </p>
        </form>

        {view.kind === "idle" && (
          <section className="intro">
            <p>
              Bursar inspects one agent role on a Safe: <strong>what can the agent do</strong>, <strong>how much</strong>, and <strong>what was verified</strong>. Configuration, execution tests and the overall verification are separate results; none stands in for another.
            </p>
          </section>
        )}

        {view.kind === "loading" && (
          <section className="status" role="status" aria-live="polite" data-testid="loading">
            <p>Reading the configuration at one block…</p>
            {view.slow && <p className="help">The RPC endpoint is slow; still waiting.</p>}
          </section>
        )}

        {view.kind === "problem" && (
          <section className="status problem" role="alert" data-testid="problem">
            <h2>{view.title}</h2>
            <p>{view.message}</p>
            {view.retry && (
              <button type="button" onClick={() => void inspect()}>
                Retry
              </button>
            )}
          </section>
        )}

        {model && (
          <>
            {model.source.kind === "recorded-local-fork" && (
              <p className="banner" data-testid="recorded-banner">
                {model.level && (
                  <strong className="level" data-testid="level">
                    {model.level.label}.{" "}
                  </strong>
                )}
                {model.level?.detail} {model.source.detail}
              </p>
            )}
            <section className={`summary ${model.summary.established ? "" : "not-established"}`} data-testid="summary">
              <h2>What can this agent do?</h2>
              {model.summary.lines.map((l, i) => (
                <p key={i}>{l}</p>
              ))}
            </section>
            <div className="cards">
              <ResultCard index="01" title="Configuration" card={model.configuration} testId="card-configuration" />
              <ResultCard index="02" title="Execution evidence" card={model.execution} testId="card-execution" />
              <ResultCard index="03" title="Role verification" card={model.overall} testId="card-overall" />
            </div>
            {model.revocation && <Revocation v={model.revocation} />}
            {model.drift && <Drift v={model.drift} />}
            {model.controls && <Controls controls={model.controls} />}
            <Evidence r={model.result} />
          </>
        )}

        <section className="examples">
          <h2>Recorded cases</h2>
          <p className="help">From actual inspector runs on a local fork of Base. The public demo Safe on Base can be inspected live above; its result is configuration evidence only.</p>
          <ul>
            {RECORDED.map((r) => (
              <li key={r.id}>
                <button type="button" className="link" onClick={() => showRecorded(r)} data-testid={`example-${r.id}`}>
                  {r.title}
                </button>
              </li>
            ))}
          </ul>
        </section>
      </main>

      <footer>
        <p>Bursar does not certify wallet security or protect against trading losses. A result covers one role at one block, not the whole wallet. Unsupported configurations remain unverified.</p>
      </footer>
    </div>
  );
}
