# Spec #57: live Three.js hero and recorded-evidence panel on the front page

Sun 6 December 2026. Issue [#57](https://github.com/iam-dev/bursar/issues/57). **Status: narrowed
by the builder, 6 December 2026, about 03:30 Netherlands time. Only the static evidence panel
(#57.2, with the narrowed #57.4 and #57.6) is approved, as a presentation exception of at most 30
minutes; the Three.js integration (#57.1, #57.3, #57.5) is deferred and kept as a design record.**
Branch `task/57-evidence-panel` from `main` (`8cd26e9`). Not a submission gate. No public
transaction is authorised. #57 is not complete if only the panel ships.

## Builder decisions (6 December 2026)

| # | Decision |
| --- | --- |
| D1 | Limited presentation exception for the static recorded-evidence panel only, at most 30 minutes; defer it too if it risks deployment or submission |
| D2 | Branch `task/57-evidence-panel` from current `main` |
| D3 | Keep the WebM, MP4 and poster; the existing animation is unchanged |
| D4 | Keeping the numerical result until the loop restarts is approved for future Three.js work |
| D5 | `three@0.187.0` accepted in principle; not installed now |
| D6 | Intro copy and the pinned "View evidence" link approved; the primary CTA stays "Explore the recorded demo →" to `#/inspect/example` |
| W1 | Wording: the concept's caption "Permission mismatch: rejected in simulation" is wrong; "permission mismatch" is a configuration verdict. Use "Allowance exceeded: rejected in simulation. Nothing is sent." |

No changes to the inspector, the verification engine, the existing animation, runtime dependencies
or historical evidence. After this, no further presentation work.

The draft below is kept unchanged as the deferred design record; where it differs from the decisions
above, the decisions apply.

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
  a lost context: poster plus the text steps. Reduced motion: final frame, no motion, no parallax.
- Unmount disposes geometries, materials, the renderer and every observer and listener (production
  item from the review). Label-size cache refreshed after `document.fonts.ready` (review P2), guarded
  against unmount. Review P2: no overlap at the 15 s chip change on narrow screens.
- **Done when:** unit tests show the poster and text in jsdom (no WebGL), the pause button toggles,
  and `dispose` runs on unmount (scene module mocked).
- **Verify:** `cd app && npx vitest run test/site.test.tsx test/hero.test.tsx`

### #57.4 Front page wiring

- `Landing.tsx`: the hero above, the evidence panel below it, copy and CTAs per D6, the existing
  evidence label kept, the concept banner and placeholder links not carried over; D3 asset removal.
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

## Not in scope

Verification logic, the inspector, backend or wallet work, new evidence or recordings, `FEEDBACK.md`
(no Uniswap integration change), any public transaction. Bursar's wording rules apply to all copy.
