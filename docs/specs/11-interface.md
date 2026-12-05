# #11 Single-screen interface with loading and error states (spec)

Drafted Sat 5 December 2026, about 10:50, by Claude Code. **Status: draft, awaiting the builder's
approval. Nothing is scaffolded until it is approved.** Issue:
[#11](https://github.com/iam-dev/bursar/issues/11). Branch: `task/11-interface`, started from
`task/10-inspector` at `34b8b4e` so that the inspector is available before PR #42 is merged; once
#42 is on `main`, the branch is brought up to date with `main` by a merge (no rebase).

**Goal:** one screen that answers, in plain words first and with the evidence behind an expand:
*what can my agent do, how much, and what was verified*. It shows the three evidence results
separately and never lets one stand in for another.

## "Done when" (Notion, issue #11)

> One screen shows what the agent can do, how much, and what was verified; example-address button
> works; wrong network, bad address, RPC timeout and inconclusive results each show a clear state

Additional criterion on the issue: the front end is deployed at a public URL that works in a fresh
incognito browser without developer credentials.

## Decisions (builder, 5 December)

1. **Stack: Vite + React + TypeScript + viem**, unless a concrete server-side requirement justifies
   Next.js. None is known (see "Why no server"); subtask 11.1 checks it before anything else is
   built. If it finds one, work stops and the builder decides.
2. **Reuse the inspector and its output schema v1** (`inspector/src`, `InspectionResult`). The
   interface adds no inspection logic and changes neither the inspector nor the schema (#10 is
   frozen).
3. **Priority:** a polished, understandable demonstration of the three evidence results.

## Not in scope

- Running execution tests, live or recorded. That is #12; this task only shows its result slot.
- Revocation (#13), the agent loop (#14), before-and-after replay and drift (#15), the polish
  pass (#16), and ENS, export or multiple roles (#19).
- Wallet connection or signing: the screen only reads.
- Arbitrary Safes. A Safe that is not a registered demonstration gets the inspector's "unknown
  (outside the supported demonstration)".
- Any change to `inspector/`.
- `FEEDBACK.md`: the interface is not Uniswap-specific.

## Why no server

The inspector is TypeScript + viem with an injected EIP-1193 reader. Only `cli.ts` uses Node
(`node:fs`), so `inspect()` can run in the browser. Every read is public chain state, so nothing
needs a secret, provided the RPC endpoint is public or a browser-restricted key (domain allowlist,
rate limit). A privileged RPC URL never goes into the bundle (CLAUDE.md, "Secrets and keys").

Two things could still force a server, and 11.1 checks both on day one:

- **CORS.** The Base endpoints used must answer from a browser.
- **History reads.** For public-chain evidence the inspector needs the Roles event history
  (`eth_getLogs` from the module's creation block, in 2,000-block chunks) from **two** providers.
  A public endpoint might refuse that range or rate-limit it.

If either fails, that is the concrete requirement. I report it with the error and do not switch
frameworks on my own.

## Where the data comes from

There are three sources, and each is always labelled on screen next to the result:

| Source | When | Label shown |
| --- | --- | --- |
| **Live, Base** | the public build; inspects a Safe in `PUBLIC_REGISTRY` through public Base RPC endpoints | "Live read of Base at block N" |
| **Live, local fork** | development build only (`vite dev`); a loopback anvil with the #10 fixtures, registry from `inspector/.fixtures/fixtures.json` | "Local fork of Base at block N (development)" |
| **Recorded** | the public build while #9 is deferred, **if the builder agrees (question 1)** | "Recorded on a local fork of Base at block N, commit X; not a live read" |

`PUBLIC_REGISTRY` is empty until #9 is deployed. So today a live read of any address on Base gives
"unknown (outside the supported demonstration)". The example-address button can only show
"matches preset" on the public URL through a recorded result, or once #9 is done.

The local-fork mode never ships in the public build. Its registry is loaded only by the dev server,
and the build check in 11.7 makes sure no loopback URL or fixture registry is in the bundle.

## The screen

One page with no navigation. Top to bottom:

```
Bursar                                         [Live read of Base · block 65,890,123]
Know what your agent can do with your treasury.

Safe address [0x…………………………………………] [Inspect]  [Use example address]

┌ What the agent can do ───────────────────────────────────────────────────────┐
│ Agent 0xAb…12 may swap WETH for USDC through the Uniswap Universal Router,   │
│ with the Safe as recipient, up to 0.05 WETH authorized input in total.       │
│ Remaining authorized input: 0.04 WETH (stored allowance, one-off).            │
└───────────────────────────────────────────────────────────────────────────────┘
┌ 1 Configuration ─────────┐ ┌ 2 Execution tests ───────┐ ┌ 3 Role verification ──┐
│ ✓ Matches preset         │ │ ○ Not evaluated here     │ │ – Not verified        │
│ read at block N          │ │ (shown with #12)         │ │ execution evidence     │
│                          │ │                          │ │ is missing             │
└──────────────────────────┘ └──────────────────────────┘ └────────────────────────┘
▸ Evidence: 14 checks, 0 reasons, 0 warnings, scope of claim
```

- **"What the agent can do"** is built from the registration, the literals and
  `operationalState`.
  - It describes the preset only when result 1 is "matches preset".
  - On a mismatch or an unknown result it says, in plain words, that what the agent can do is
    **not established**, and lists the reasons.
  - It never describes a permission the inspector did not match.
- **The three result cards.** Each has a colour, an icon and a text label, never colour alone. The
  colours come from the Visual Brand Guide v0.4.

  | State | Colour |
  | --- | --- |
  | Matches preset, or verified within scope | `#15704F` |
  | Unknown or inconclusive | `#946200` |
  | Permission mismatch | `#B42318` |
  | Not evaluated, or not verified | Slate `#53657A`, neutral |

  - **Card 1** shows `result`, the block number and hash, and the source.
  - **Card 2** shows "Not evaluated here" until #12 supplies execution evidence. That is an honest
    state, not a half-built panel.
  - **Card 3** shows result 3, derived by the rule in CLAUDE.md (see 11.2). With no execution
    evidence it is always "not verified", and it says which evidence is missing.
- **The evidence expand** shows everything in `InspectionResult`:
  - the checks with status and detail, the reasons (code, check and message) and the warnings;
  - operational state: the stored allowance record, the effective allowance or "unknown",
    approvals, the Permit2 expiry and balances;
  - the other roles, listed as outside the verified scope;
  - the scope of claim: included, excluded, assumptions and limitations;
  - the raw JSON, copyable.

  Technical values are set in IBM Plex Mono.
- **The state follows `status` and reason codes, never detail text.** This was a non-blocking
  requirement from the PR #42 review.
- **Wording.** It uses "authorized input", "matches preset", "unknown", "inconclusive" and
  "verified bounded role". It never uses "safe" as a claim, "secure", "guaranteed" or "maximum
  loss". The footer says plainly that Bursar does not certify wallet security or protect against
  trading losses, and that the result covers one role, not the whole wallet. No shield icon.

## States (done-when)

| State | Trigger | What the screen shows |
| --- | --- | --- |
| Idle | first load | the input, the example button, one line on what Bursar checks |
| Bad address | input is not a 20-byte hex address (viem `isAddress`); a mixed-case checksum mismatch is flagged too | an inline message on the input; nothing is sent |
| Loading | inspection running | the cards in a loading state, with the source and an elapsed time; Inspect is disabled |
| Slow RPC | no answer after 8 s | "The RPC endpoint is slow; still waiting" |
| RPC timeout | no answer after 45 s, or the reader's own timeout | a timeout state naming the endpoint host, with Retry; **no result card shows a result** |
| Wrong network | `eth_chainId` is not 8453, checked before inspecting | "This endpoint is not Base (chain ID X)"; no inspection is run |
| RPC error | an `EvidenceError` that is not a timeout, before any result | the error code and message, with Retry |
| Unknown or inconclusive | `result` is "unknown", including an address outside the demonstration | the amber card 1 with the reasons in plain words; card 3 "not verified" |
| Mismatch | `result` is "permission mismatch" | the red card 1 with each mismatch reason |
| Matches preset | `result` is "matches preset" | the green card 1; card 3 still "not verified" until #12 |

When the inspector itself returns "unknown" because of an RPC failure partway through (its own
`rpc-error` and `malformed-response` reasons), that is shown as an **unknown result**, not as a
timeout. Only a failure with no `InspectionResult` at all gives the timeout or error state.

## Layout of the code

```
app/                      Vite + React + TypeScript
  src/model.ts            pure: InspectionResult (+ registration, source) -> ScreenModel; result 3 rule
  src/run.ts              chain-ID check, timeout and slow-RPC timers around inspect()
  src/components/…        Header, AddressForm, Summary, ResultCard, Evidence
  src/recorded/*.json     recorded inspections (only if question 1 is yes)
  test/                   Vitest + Testing Library on recorded JSON and a fake EIP-1193
  e2e/                    Playwright against the local fork (development mode)
```

- `app/` imports the inspector from `../inspector/src` through a Vite alias, not a copy, so there
  is one implementation.
- Dependencies are pinned to exact versions, as in `inspector/`. I check them on the registry when
  scaffolding.

## Subtasks

| # | Subtask | Done when | Verify |
| --- | --- | --- | --- |
| 11.0 | Spec and decisions | this file approved; the decision in `docs/decisions.md`; the checklist on issue #11 and Notion | builder approval |
| 11.1 | Scaffold and browser feasibility | `app/` scaffolded. In a headless browser (Playwright), `inspect()` runs on the local fork's demo fixture and returns "matches preset". Read-only probe of the Base RPC endpoints chosen (question 2): CORS, `eth_chainId`, and `eth_getLogs` over a 2,000-block range. Outcome recorded in the spec; if it fails, stop and ask | `npm run build`; `npx playwright test e2e/feasibility` |
| 11.2 | Screen model | `model.ts` maps each `InspectionResult` to the summary sentence, three cards and the evidence. Result 3 is "verified within scope" only when result 1 is "matches preset", execution evidence is complete and expected, and the scope checks are done; otherwise "not verified" with what is missing. Tests on recorded JSON for match, mismatch, unknown, outside the demonstration, periodic allowance and after-swap | `npm test` (unit) |
| 11.3 | Components and styling | the screen above, with brand colours, Inter and IBM Plex Mono (system fallbacks), keyboard focus and labelled icons. Testing Library tests: each card's text and label, and the evidence expand | `npm test` |
| 11.4 | Input and network states | bad address, slow RPC, timeout, wrong network, RPC error, and the example-address button, each with a test against a fake EIP-1193 provider (delayed, wrong chain, failing) | `npm test` |
| 11.5 | Recorded results (only if question 1 is yes) | a script runs the inspector CLI on the local fork and writes the demo, one mismatch and one unknown result with block, commit and source; the screen labels them "recorded, not a live read" | `npm run record` on the fork; `npm test` |
| 11.6 | End-to-end on the local fork | Playwright: the demo matches, a mismatch fixture and an unknown fixture each show their state; screenshots at device scale 2 kept as evidence | `npx playwright test` |
| 11.7 | Public build, CI and deployment | CI runs app typecheck, tests and build; the bundle contains no loopback URL, fixture registry or key. Deployed to a public URL (question 2); a fresh incognito browser loads it and the example button works; a result section in this spec; `AI-USE.md`; checklists; pull request | CI; incognito check by the builder |

## Questions for the builder

1. **Recorded results on the public URL while #9 is deferred?** Without them, the public URL can
   only show "unknown (outside the supported demonstration)" until the mainnet demo Safe is
   deployed and registered. My recommendation is yes, clearly labelled "recorded on a local fork,
   not a live read", and replaced by live reads once #9 is done. This is level C of the cut order,
   applied to configuration evidence.
2. **Hosting and RPC endpoints.** Where should the public build go (for example Vercel, Netlify or
   GitHub Pages)? I can't deploy from this session without credentials, so you either deploy it or
   give a deploy route. Which two public Base endpoints should be used for live reads? 11.1 probes
   them read-only.
3. **Branch.** May `task/11-interface` be pushed? The spec is committed there locally and not
   pushed yet.
4. **Result-3 rule in #11.** I propose putting the pure "overall verification" function in
   `model.ts` now, tested, so that #12 only supplies execution evidence. The alternative is leaving
   it to #12 and showing a fixed "not verified" here.

## Time

About 4 to 5 hours: 11.1 one hour, 11.2 to 11.4 two hours, 11.5 and 11.6 one hour, 11.7 under one
hour if the deployment route is ready. Phase 3 has the time, and #12 to #15 build on this screen.
