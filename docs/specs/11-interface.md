# #11 Single-screen interface with loading and error states (spec)

Drafted Sat 5 December 2026, about 10:50, by Claude Code. Amended about 12:15 after the builder's
review of the reported draft (conditional approval; amendments F1 to F7 and the answers to the four
questions, below). **Status: approved with these amendments; implemented (see "Result"); awaiting the builder's deployment and incognito check (F6).** Issue:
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
4. **Recorded results on the public URL while #9 is deferred: yes,** generated from actual
   successful local-fork runs and labelled prominently as recorded local-fork evidence, not a live
   public-chain inspection. Recording does not complete #9.
5. **Hosting: Vercel, static, deployed by the builder** (repository `iam-dev/bursar`, framework
   Vite, build `npm run build`, output `dist`, public, public RPC configuration only). The build
   must reach the inspector source outside `app/`.
6. **RPC candidates:** `https://mainnet.base.org` and `https://base-rpc.publicnode.com`. Their
   suitability is not assumed: 11.4 tests CORS, history reads and rate limits. Base documents its
   public endpoint as rate-limited and not for production traffic.
7. **Branch:** `task/11-interface` may be pushed.
8. **The overall verification rule is implemented and unit-tested in #11** as a pure typed function;
   #12 supplies execution evidence later.
9. **Order of work:** (1) static build and recorded example, with no RPC dependency; (2) main
   interface and evidence cards; (3) live inspector integration; (4) error states and focused tests;
   (5) public hosting and the incognito test. A failing RPC endpoint is escalated but does not block
   the recorded demonstration, and must not consume hours.
10. **Not built:** animations, wallet connection, routing, authentication, dashboards, settings,
    trading functionality. One screen.

## Review amendments (builder, 5 December)

| | Amendment | Where |
| --- | --- | --- |
| F1 | Recorded evidence comes from an actual successful inspector run and carries the source commit, the block number and hash the inspector read, and the inspected identities (fixture, Safe, Roles, role key, agent). Nothing is fabricated; the pinned upstream fork block is never given as the block of later fixture transactions (the inspector reports the block it actually read) | 11.1 |
| F2 | Recorded configuration evidence is never combined with unrelated live execution evidence to produce a verified result: the rule requires the same source, identities and block snapshot | 11.2 |
| F3 | The rule requires every **named** control (below), not every control the caller supplies. A missing control means not verified | 11.2 |
| F4 | A new address or inspection clears any earlier result at once; late answers from superseded or timed-out requests are ignored | 11.5 |
| F5 | The recorded demonstration works with no network access to Base RPC providers (bundled JSON, no fetch) | 11.1, 11.6 |
| F6 | #11 is accepted only after the actual published URL is tested in a fresh incognito browser without developer credentials | 11.7 |
| F7 | The Visual Brand Guide is followed (colour values, type families, wording), within the kickoff rule: no pre-kickoff asset is imported. The wordmark is plain text in CSS written after kickoff; the guide's artwork and retired concepts are not used; fonts fall back to system fonts and no font file is bundled | 11.3 |

## Overall verification rule (result 3)

`overallVerification(configuration, execution, scope)` in `app/src/verification.ts`, pure and typed.

- **Named controls** (CLAUDE.md, "Definition of done"):
  - `authorized-swap` must end as "authorized action succeeded";
  - `transfer`, `changed-recipient`, `over-allowance`, `approve` and `unapproved-token` must each end
    as "expected rejection", with the reason established.
- **Compatibility:** the execution evidence must name the same source, Safe, Roles module, role key,
  agent and block hash as the configuration result.

It returns "verified within scope" only when all of these hold:

- result 1 is "matches preset";
- every named control is present, with its expected outcome and an established reason;
- the evidence is compatible;
- the scope checks (`safe`, `agent`, `membership`, `other-roles`) have passed.

Anything else is "not verified", with the list of what is missing. Required unit tests, one per row:

| Configuration | Execution evidence | Scope checks | Result |
| --- | --- | --- | --- |
| matches | missing | complete | not verified |
| matches | all named controls as expected | complete | verified within scope |
| matches | one control inconclusive | complete | not verified |
| matches | unexpected success | complete | not verified |
| matches | one named control missing | complete | not verified |
| mismatch | all as expected | complete | not verified |
| unknown | all as expected | complete | not verified |
| matches | all as expected | incomplete | not verified |
| matches | evidence from another role, agent or block | complete | not verified |
| recorded configuration | live execution evidence | complete | not verified |

In #11 no execution evidence exists, so the screen always shows "not verified" for result 3.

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
| **Recorded** | the public build while #9 is deferred (decision 4); bundled JSON, no RPC needed | "Recorded on a local fork of Base at block N, commit X; not a live read" |

**Current status (6 Dec, #9.7):** the Base mainnet demo Safe is deployed and registered in `PUBLIC_REGISTRY`; the inspector reads it live and returns "matches preset" (configuration evidence only; `docs/deployments/base-mainnet-public-inspection.txt`). The "#9 deferred" text below is the record of the earlier decision.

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
  src/verification.ts     pure: the result 3 rule
  src/model.ts            pure: InspectionResult -> ScreenModel
  src/run.ts              chain-ID check, timeout and slow-RPC timers around inspect()
  src/components/…        Header, AddressForm, Summary, ResultCard, Evidence
  src/recorded/*.json     recorded inspections from real local-fork runs (11.1)
  test/                   Vitest + Testing Library on recorded JSON and a fake EIP-1193
  e2e/                    Playwright against the local fork (development mode)
```

- `app/` imports the inspector from `../inspector/src` through a Vite alias, not a copy, so there
  is one implementation.
- Dependencies are pinned to exact versions, as in `inspector/`. I check them on the registry when
  scaffolding.

## Subtasks

In the builder's order of work. Each subtask ends with its own commit.

| # | Subtask | Done when | Verify |
| --- | --- | --- | --- |
| 11.0 | Spec, amendments and decisions | this file amended; decisions in `docs/decisions.md`; the checklist on issue #11 and Notion | builder approval (given with amendments) |
| 11.1 | Scaffold, static build, recorded example | `app/` builds statically. A recorder runs the inspector on the local fork (the #10 global setup and fixtures, unchanged) and writes the demo, after-swap, one mismatch and one unknown result, each with commit, block, hash and identities (F1). The built page shows the recorded demo with no network access (F5) | `npm run build`; `npm run record` on the fork |
| 11.2 | Verification rule and screen model | `verification.ts` with the table's tests; `model.ts` maps an `InspectionResult` to the summary, the three cards and the evidence, by status and reason codes only | `npm test` |
| 11.3 | Main interface and evidence cards | the screen above with brand colours and type (F7), labelled icons and keyboard focus; component tests for each card state and the evidence expand | `npm test` |
| 11.4 | Live inspector integration | the browser runs `inspect()` against an RPC endpoint; a read-only probe of the two candidates (CORS, `eth_chainId`, `eth_getLogs` over 2,000 blocks) recorded in this spec. A failure is escalated, not chased | Playwright on the local fork; probe output |
| 11.5 | Error states and stale results | bad address, slow RPC, timeout, wrong network, RPC error and the example button, each tested with a fake EIP-1193; a new request clears the old result and late answers are ignored (F4) | `npm test` |
| 11.6 | End-to-end check | Playwright: the recorded demo with the network blocked (F5); on the local fork the demo matches, and a mismatch and an unknown fixture show their states; screenshots at device scale 2 | `npx playwright test` |
| 11.7 | Public build, CI and deployment | CI runs app typecheck, tests and build; the bundle contains no loopback URL, fixture registry or key; deployment notes for Vercel; result section; `AI-USE.md`; checklists; pull request. Accepted only after the builder tests the published URL in a fresh incognito browser (F6) | CI; the builder's incognito check |
| 11.8 | Points from the review of PR #43 (5 December) | R1: the chain is part of the evidence context (taken from the inspector's passed `source` check, else no context); a negative test for each identity mismatch (chain, block, role, agent, Safe, module, source). R3: the recorded designation is on the configuration card itself and never inside the expand. R4: after a positive result, a failed, timed-out, wrong-network, invalid or superseded request leaves no result visible. R2, R5, R6, R7 are recorded below | `npx vitest run` in `app/`; e2e |

## RPC probe (11.4), 5 December, about 13:20

**Escalated, not resolved; public RPC compatibility stays unverified (R2)** until the endpoints
are tested from the actual deployed browser origin. A successful Node.js probe alone would not
establish browser compatibility (CORS is enforced by the browser). The probe could not run from the build session: its network policy
refuses both hosts (`403 Forbidden (agent proxy: no rule or network setting allows this host)` for
`mainnet.base.org` and `base-rpc.publicnode.com`). That is a property of the session, not evidence
about the endpoints. Their CORS answers, history reads and rate limits are therefore **untested**.

- The live path itself works in a real browser: Playwright runs `inspect()` in Chromium against a
  local anvil fork (`app/e2e/screen.e2e.ts`; demo, mismatch and unknown all show their states).
- To test the candidates, the builder can run `node app/scripts/probe-rpc.mjs <deployed origin>`
  from a normal machine (read-only: `eth_chainId`, `eth_blockNumber`, `eth_getLogs` over 2,000
  blocks, plus a CORS preflight). The other way is to open the deployed page and inspect any
  address: a refused endpoint shows the "could not run" state, never a result.
- The recorded demonstration does not depend on either endpoint (F5).

## Deployment on the builder's VPS (11.7, builder-managed; replaces Vercel, 5 December)

The builder hosts on a VPS instead of Vercel. The app is a static site: no server process, no
environment variable and no secret on the VPS. `app/vercel.json` is unused there.

1. **Build** (on the VPS or any machine with Node.js 20.19 or later and git):

   ```bash
   git clone https://github.com/iam-dev/bursar.git && cd bursar && git checkout main
   git rev-parse HEAD   # record this SHA as the deployed commit
   cd app && npm ci && npm run build && npm run check-bundle
   ```

   Corrected 6 Dec (#16.7.8): this step first checked out `task/11-interface`, which would build an
   old interface. Build the final reviewed commit on `main`, and record the deployed SHA (for
   example on #66 and in `docs/decisions.md`).

   The build needs `inspector/src` beside `app/` (the full checkout), but not `inspector`'s own
   dependencies.
2. **Serve** `app/dist/` over HTTPS with any static web server. Example for nginx with a
   Let's Encrypt certificate (`certbot --nginx -d <domain>`):

   ```nginx
   server {
     server_name <domain>;
     root /var/www/bursar;          # contents of app/dist/
     index index.html;
     location / { try_files $uri /index.html; }
     location /assets/ { add_header Cache-Control "public, max-age=31536000, immutable"; }
     add_header Content-Security-Policy "default-src 'self'; connect-src 'self' https://base-rpc.publicnode.com https://base.gateway.tenderly.co; img-src 'self' data:; style-src 'self'; script-src 'self'; frame-ancestors 'none'" always;
     add_header X-Content-Type-Options nosniff always;
     add_header Referrer-Policy no-referrer always;
   }
   ```

   Checked 6 Dec (#16.7.8) against the current frontend (`main` at `be61d1e` plus documentation
   changes): `app/dist` served with exactly these three headers and loaded in Chromium. No CSP
   violation and no console error on `/` with the Three.js hero (WebGL canvas), on `/` with WebGL
   disabled (the video fallback plays `hero-loop.webm`), or on `/#/inspect`. The page loads no web
   fonts (system fonts only). Live reads to the two RPC hosts are allowed by `connect-src`; they
   were not exercised here. Record: `docs/spikes/16-docs-audit-checks.txt`.

   With Caddy, `bursar.example { root * /var/www/bursar; file_server }` gives HTTPS automatically.
   The policy above allows the browser to reach only the two default RPC endpoints (changed on 6 Dec,
   #9.7: `mainnet.base.org` refuses `eth_getLogs`, so `base.gateway.tenderly.co` replaced it). If other endpoints are
   configured at build time (`VITE_BURSAR_RPC_PRIMARY` / `_SECONDARY`, public endpoints only),
   update `connect-src` to match.
3. **Record for R5:** the URL, the commit built (`git rev-parse HEAD`), and the incognito results.

## Deployment on Vercel (alternative, not used)

`app/vercel.json` sets the framework (Vite), `npm ci`, the build plus the bundle check, and the
output `dist`. In the Vercel project:

| Setting | Value |
| --- | --- |
| Repository | `iam-dev/bursar`, branch `task/11-interface` for a preview, `main` after merge |
| Root Directory | `app` |
| Include files outside the Root Directory | **on** (the app imports `../inspector/src`; `viem` resolves from `app/node_modules`, so `inspector/` needs no install) |
| Environment variables | none needed. Optional `VITE_BURSAR_RPC_PRIMARY` / `VITE_BURSAR_RPC_SECONDARY` may only hold **public** endpoints: anything `VITE_` is in the browser bundle |
| Access | public, no deployment protection |

Acceptance (F6): open the published URL in a fresh incognito window without developer credentials;
**Load example** shows "Matches preset" with the recorded-evidence label; then inspect any address
to see how the live endpoints answer (a refusal shows the "could not run" state).

## Result (5 December, about 13:25)

| Done-when or amendment | Evidence |
| --- | --- |
| One screen: what the agent can do, how much, what was verified | `app/src/App.tsx`, `app/src/model.ts`; `test/model.test.ts`, `test/app.test.tsx`; `e2e/screenshots/recorded-demo.png` |
| Example-address button works | "Load example" shows the recorded demo; `test/app.test.tsx`, `test/states.test.tsx`; the e2e test with the network blocked |
| Wrong network, bad address, RPC timeout, inconclusive (unknown) states | `test/states.test.tsx` (fake EIP-1193: chain 1, never-answering, refused, unregistered); `e2e/screenshots/live-unknown.png` |
| Three separate results; result 3 rule (decision 8, F2, F3) | `app/src/verification.ts`; `test/verification.test.ts`, one test per row of the rule table plus duplicates and the reason-not-established case |
| F1 recorded provenance | `app/record/record.test.ts` writes `app/src/recorded/*.json` from runs at `8ac7e82` (inspector unchanged), read at block 65,890,303 on a fork of 65,890,000; checked in `test/model.test.ts` |
| F4 stale results | `test/states.test.tsx` (late answer ignored, new address clears); e2e |
| F5 no RPC for the recorded demo | e2e with every non-local request aborted: zero external requests |
| F6 published URL in incognito | **open**: the builder deploys and checks (deployment notes above) |
| F7 brand within the kickoff rule | `app/src/styles.css`, `app/src/components/Icon.tsx`: written for #11, colour values and type families from the guide, no imported asset or font file |
| Live reads in a browser | `e2e/screen.e2e.ts` on the local fork: demo, mismatch and unknown, 5 of 5 passed |
| No secrets in the bundle | `npm run check-bundle` in CI and in the Vercel build |
| Public RPC candidates | **untested** from the build session (network policy); escalated, see "RPC probe" |

Counts: 37 unit and component tests (`npx vitest run` in `app/`); 5 end-to-end tests on a fresh
local fork (`npm run e2e`, needs anvil, forge and `BASE_RPC_URL`). No `FEEDBACK.md` change.

## Review of PR #43 (builder, 5 December): acceptance record

Provisionally accepted as an implementation; final acceptance open. #11 stays in Doing.

| | Point | State |
| --- | --- | --- |
| R1 | Evidence from a different chain, block, role, agent or source never verifies | done in 11.8 (tests in `test/verification.test.ts`) |
| R2 | Public RPC compatibility unverified until tested from the deployed origin | open (the builder) |
| R3 | Recorded designation visible without the expand | done in 11.8 (`test/app.test.tsx`) |
| R4 | No earlier positive result survives a failed, timed-out or superseded request | done in 11.8 (`test/states.test.tsx`) |
| R5 | 11.7 open until the builder's Vercel deployment and incognito test | open. To record: deployed URL, commit SHA, Load example result, live-read result per endpoint |
| R6 | After #42 is merged: merge `main` into this branch (no rebase), rerun CI, check that the PR diff holds only #11 changes | open (waits for #42) |
| R7 | Process | the 62-minute interval between `8ac7e82` (12:13) and `92ef4cf` (13:15) is a minor deviation from the hourly-commit rule; history is not changed |

## Questions for the builder

Answered on 5 December; see decisions 4 to 8.

## Time

About 4 to 5 hours: 11.1 one hour, 11.2 to 11.4 two hours, 11.5 and 11.6 one hour, 11.7 under one
hour if the deployment route is ready. Phase 3 has the time, and #12 to #15 build on this screen.
