# Spec #30: feedback-session demonstration

Fri 4 December 2026. Builder decision in the session: option 2 (readable terminal demonstration),
timeboxed to 30 minutes; during the task the builder also asked for the same presentation as a page.
The builder's message is the approved design; this file records it. Items marked *(Claude's call)*
were not specified by the builder.

## Intent

Make the value of Bursar understandable in about a minute at the Project Feedback Session
(4 December, 19:00): a working demonstration backed by execution evidence. The session validates
the product concept, not the interface.

## Scope

- Presentation only. It renders the existing #5 simulation records
  (`docs/spikes/05-simulation-records.json`). Outcome, enforcement layer, cause and decoded reason are
  printed as recorded; nothing is classified again.
- Three scenarios, chosen by `controlId`: `positive` (legitimate agent), `recipient-agent`
  (simulated compromised agent), `unrelated-failure` (insufficient WETH, inconclusive).
- Shows the spending policy, enforcement layer, decoded reason and block information; labels the
  evidence as local-fork, not public-chain; states that overall role verification is not established.
- Two evidence modes: recorded (the committed records) and fresh (run `script/simulate.sh` first).
- Kept apart from the core implementation: `script/demo.sh` and `docs/demo/`. `script/simulate.sh`,
  `src/` and `test/` do not change.

**Not in scope:** a frontend framework, new dependencies, new controls, a prompt-injection system,
any claim of configuration match or overall role verification.

## Approaches considered

1. Show the raw commands and the spike table: no work, hard to read in a minute.
2. **Readable rendering of the existing records (chosen by the builder).**
3. A first product screen: Phase 3 work before the Phase 2 gate; rejected.

## Calls made by Claude Code

- Recorded mode reads the records from the last commit (`git show HEAD:...`), so a fresh run that
  overwrites the working file cannot be shown as recorded evidence. *(Claude's call)*
- Policy figures (authorized input, swap amount) are read from the constants in
  `src/presets/ExperimentalWethUsdcPreset.sol` at run time, not retyped. *(Claude's call)*
- The swap output (15.485820 USDC) is not in the read-only records; it is shown as the executed
  fork-test result from spike #4, with that label. *(Claude's call)*
- The instruction sentences are illustrative; each scenario states that the control is the
  transaction, not a prompt. *(Claude's call)*
- The page is one self-contained HTML file built from the same records by `script/demo.sh --html`;
  colours and type follow the Visual Brand Guide. It is a presentation aid, not the product
  frontend. *(Claude's call)*

## Subtasks

| # | Subtask | Done when | Verify |
| --- | --- | --- | --- |
| 30.1 | Spec, issue and task branch | this file is committed on `task/30-feedback-demo` | `git log --oneline -1 -- docs/specs/30-feedback-demo.md` |
| 30.2 | Terminal rendering | `script/demo.sh` prints the policy and three scenarios from the recorded records with layer, decoded reason, block and the local-fork label; `--fresh` runs the simulator first; a missing or inconsistent record stops with an error | `script/demo.sh` and `script/demo.sh --check` |
| 30.3 | Presentation page | `script/demo.sh --html` writes `docs/demo/feedback-session.html` from the same records; the page shows the same three scenarios and labels | `script/demo.sh --html && grep -c controlId docs/demo/feedback-session.html` |

Limits: `--fresh` needs anvil, forge, cast, curl and `BASE_RPC_URL`. Run in the cloud session on
4 December: same three outcomes as the recorded evidence, new local block hash. The builder should
run it once on the machine used for the session.

## Corrections after the builder's review (4 Dec)

- Fresh records are kept in `sim-out/demo-fresh-records.json` (git-ignored); the committed records
  file is put back after the run.
- The policy block is titled "Experimental fixture policy" and says the configuration is not verified.
- The page loads no remote fonts (system fallbacks), so it works offline.
- #30 is recorded in Notion as a presentation task, not a product feature.
