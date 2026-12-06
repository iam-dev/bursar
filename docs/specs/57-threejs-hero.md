# Spec #57: live Three.js hero and recorded-evidence panel on the front page

Sun 6 December 2026. Issue [#57](https://github.com/iam-dev/bursar/issues/57). **Status: full
scope approved by the builder, 6 December 2026, about 03:35 Netherlands time ("No I want 3js!"),
overriding the external review's recommendation to ship only the evidence panel.** Presentation
exception to the feature freeze; not a submission gate. Branch `task/57-threejs-hero` (from `main`
`8cd26e9`, carrying the spec commits). Timebox: two hours (the spec's recommendation; the builder can
cut it). No public transaction is authorised.

## Builder decisions (6 December 2026)

| # | Decision |
| --- | --- |
| D1 | Exception granted for the full scope: live Three.js hero and the evidence panel. Two-hour timebox; if it runs out, ship the panel and keep the Remotion loop. |
| D2 | Branch `task/57-threejs-hero` |
| D3 | Keep `hero-loop.webm`, `hero-loop.mp4` and `hero-poster.jpg` (review): the existing Remotion hero becomes the fallback where WebGL or the Three.js chunk is unavailable |
| D4 | Keep the numerical result caption until the loop restarts |
| D5 | `three@0.187.0`, as in `video/` |
| D6 | Intro copy and the pinned "View evidence" link from the concept; the primary CTA stays "Explore the recorded demo →" to `#/inspect/example` (review) |
| W1 | The concept's caption "Permission mismatch: rejected in simulation" is wrong: "permission mismatch" is a configuration verdict. Use "Allowance exceeded: rejected in simulation. Nothing is sent." |

No changes to the inspector, the verification engine or historical evidence. Where the draft below
differs from these decisions, the decisions apply.

## Intent

Bring the approved revision 3 concept (external review, 6 December: "Design approved. Ready for
production integration") into the front page in `app/`: a live Three.js replay of the recorded agent
run, plus a static "Recorded execution evidence" panel that works without WebGL or animation.

Reference source, reviewed three times: [`57-assets/hero-concept-r3.html`](57-assets/hero-concept-r3.html)
(private preview: https://claude.ai/artifact/EgY6h1jtvipGw4aoHx2rw2). The port keeps its scene,
timeline, copy and values; it does not redesign.

## What changes from #55

#55 decided "Three.js: excluded; no new runtime dependency in `app/`". This task reverses that
decision for the front page only, so it is recorded in `docs/decisions.md`. The inspector routes
(`#/inspect`, `#/inspect/example`) must not load `three`: it is a lazily imported chunk, fetched only
by the front page and only where WebGL is available.

## Builder decisions needed (draft, superseded by the decisions above)

| # | Item | Recommendation |
| --- | --- | --- |
| D1 | Freeze exception and timebox | Grant with a two-hour timebox; it must not delay #9, public hosting (#11), the video (#21) or submission (#22). If the timebox runs out, ship 57.2 (evidence panel) alone and keep the Remotion loop. |
| D2 | Branch | `task/57-threejs-hero` from `main` (`8cd26e9`) |
| D3 | Remotion loop files in `app/public/hero/` | Remove `hero-loop.webm` and `hero-loop.mp4`; keep `hero-poster.jpg` as the first paint and the no-WebGL image. The composition stays in `video/`. |
| D4 | Final caption | Keep the numerical result ("+15.485792 USDC to the Safe · 0.04 WETH remaining") until the loop restarts; drop the repeated headline caption (review P2, optional). |
| D5 | `three` version | `0.187.0`, the exact version already used by `video/` |
| D6 | Intro copy and CTAs | As in the concept: lead "Inspect what your agent is authorized to do. Test its financial permissions before execution. Verify what the evidence supports."; primary "Open inspector →" to `#/inspect/example`; secondary "View evidence" to the transcript pinned at `af12520` |

## Subtasks

Each ends with at least one commit of its own, prefixed `#57.N:`.

### #57.1 Dependency and lazy chunk

- Add `three@0.187.0` (and `@types/three@0.187.0` as a dev dependency) to `app/`. The scene module is
  loaded with a dynamic `import()` from the front page only.
- **Done when:** the build emits `three` in its own chunk, the inspector entry does not reference it,
  and the bundle check still passes (it rejects strings such as `localhost`, which `three` must not contain).
- **Verify:** `cd app && npm run build && npm run check-bundle && grep -L "three" dist/assets/index-*.js`

### #57.2 Recorded execution evidence panel

- `app/src/EvidencePanel.tsx`: the panel from the concept (upstream block 65,890,000; execution in
  local-fork block 65,890,315; 0.05 WETH allowance; 0.08 WETH rejected in simulation, Roles:
  AllowanceExceeded; 0.01 WETH authorized in simulation and executed through Zodiac Roles;
  15.485792 USDC to the Safe; 0.04 WETH remaining; transcript pinned to `af12520`; fixed-rule agent,
  no language model). Review P1: `overflow-wrap:anywhere` on values, asymmetric grid if needed.
- **Done when:** a unit test reads `mcp/evidence/agent-transcript-d65a7e4.json` and asserts every
  number and the decoded reason shown in the panel against it.
- **Verify:** `cd app && npx vitest run test/evidence.test.tsx`

### #57.3 Three.js hero component

- Framework-free scene module `app/src/hero/scene.ts` ported from the concept:
  `createHero(stage, opts) → { setPaused(p), dispose() }`. React wrapper `app/src/hero/Hero3D.tsx`.
- First paint is the poster; the canvas replaces it once WebGL starts. No WebGL, a failed import or
  a lost context: the existing #55 Remotion hero (video, or poster under reduced motion), unchanged
  (D3). Reduced motion with WebGL: final frame, no motion, no parallax.
- Unmount disposes geometries, materials, the renderer and every observer and listener (production
  item from the review). Label-size cache refreshed after `document.fonts.ready` (review P2), guarded
  against unmount. Review P2: no overlap at the 15 s chip change on narrow screens.
- **Done when:** unit tests show the poster and text in jsdom (no WebGL), the pause button toggles,
  and `dispose` runs on unmount (scene module mocked).
- **Verify:** `cd app && npx vitest run test/site.test.tsx test/hero.test.tsx`

### #57.4 Front page wiring

- `Landing.tsx`: the hero above, the evidence panel below it, copy and CTAs per D6, the existing
  evidence label kept, the concept banner and placeholder links not carried over; assets kept (D3).
  `Watch the demo` stays hidden until #21 gives a link (F4 of #55).
- **Done when:** existing front-page and routing tests are updated for the new copy and pass; the
  inspector tests are unchanged and pass.
- **Verify:** `cd app && npm test && npm run typecheck`

### #57.5 Browser checks

- Extend the e2e suite: front page at 320, 390, 768 and 1440 px with reduced motion (final frame)
  and default motion, asserting no label leaves the stage and no two visible labels overlap;
  screenshots recorded in `docs/spikes/57-checks.txt`. The existing inspector e2e still passes if
  the RPC is available; report the actual result otherwise.
- **Done when:** the new e2e checks pass locally and the record lists widths, results and commit.
- **Verify:** `cd app && npm run build && npm run e2e`

### #57.6 Records

- `docs/decisions.md` entry (reversal of the #55 Three.js exclusion, scoped to the front page),
  `AI-USE.md` row, checklist mirrored on #57 and its Notion task, pull request to `main`.
- **Done when:** the entry and row are committed and the PR is open; the builder merges.

## Follow-up subtasks from the PR #59 review (builder: "Fix as suggested", 6 December 2026)

### #57.7 Exception-safe start (review P2)

- `createHero` releases everything it allocated (renderer, GPU resources, canvas, labels) when it
  throws before returning; the WebGL capability probe in `Hero3D` releases its temporary context.
- **Done when:** a browser check makes the start fail after the renderer exists and finds no canvas,
  label or live context left, and the #55 fallback shown.
- **Verify:** `cd app && npm run e2e:hero`

### #57.8 Deterministic timeline (review P2)

- `HeroHandle.renderAt(t)` pauses the scene and draws the frame at `t` seconds. The browser check
  steps a test harness (`app/e2e/hero-harness.html`, served by the Vite dev server only, never in the
  build) through the whole 20 s loop in 0.1 s steps at the stage sizes measured on the production
  page, so every state is checked regardless of machine speed.
- **Done when:** the stepped check passes at 320, 390, 768 and 1440 px and the harness is absent
  from `dist/`.
- **Verify:** `cd app && npm run e2e:hero && ! ls dist/e2e`

### #57.9 Real-browser behaviour (review P3)

- On the production build: pause stops the canvas changing and play resumes it; a lost WebGL
  context shows the #55 fallback; navigating front page → inspector → front page three times leaves
  one canvas, no page error and no WebGL context warning.
- **Done when:** these checks pass in `npm run e2e:hero`.

### #57.10 Hero checks in CI (review P1)

- The CI `app` job installs Chromium for the app's Playwright version and runs the hero browser
  checks on the build it already made.
- **Done when:** CI is green on the PR head with the new step.

## Not in scope

Verification logic, the inspector, backend or wallet work, new evidence or recordings, `FEEDBACK.md`
(no Uniswap integration change), any public transaction. Bursar's wording rules apply to all copy.
