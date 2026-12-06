# Spec #55: public front page with a silent Remotion hero loop

Sun 6 December 2026. Issue [#55](https://github.com/iam-dev/bursar/issues/55). **Status: approved by
the builder (Option A, amendments F1 to F4), 6 December 2026; no second approval round.** P1,
presentation only: a limited exception to the feature freeze, not a submission gate. Branch
`task/frontpage` from `main` (`d519c34`). Timebox: one hour. No public transaction is authorised.

## Intent

A judge or builder who opens the public app URL should understand in about ten seconds what Bursar
checks, see it happen, and be one click from the working inspector. The front page earns attention;
the inspector earns trust.

## Decisions (builder)

| Item | Decision |
| --- | --- |
| Hero | Remotion composition `HeroLoop` in `video/`, silent, about 12 s, pre-rendered once to a compressed video and a poster |
| Three.js | Excluded; no new runtime dependency in `app/` |
| Routes | Front page at `/`; the existing inspector, unchanged, at `#/inspect` |
| Primary CTA | "Explore the recorded demo →": opens the inspector with the recorded example loaded |
| Content | Brand title and tagline, the hero, Inspect · Test · Verify, "Built on Safe · Zodiac Roles · Uniswap · Base", the evidence label |

## Storyboard (from `mcp/evidence/agent-transcript-d65a7e4.json`)

1. The agent's role: authorized input 0.05 WETH.
2. The agent proposes 0.08 WETH: **rejected in simulation**, "Roles: AllowanceExceeded" (F1).
3. It revises to 0.01 WETH: **authorized in simulation**.
4. The swap **executes through Zodiac Roles on the local fork**: +15.485792 USDC, allowance 0.05 → 0.04 WETH.
5. "Verify before you delegate." Loop.

Label on the hero: "Animation based on recorded local-fork evidence · not a live verification".

## Amendments

- **F1** "Rejected in simulation" with "Roles: AllowanceExceeded"; simulation authorization and the
  actual local-fork execution are shown as separate steps.
- **F2** `#/inspect` works when opened directly, refreshed or shared, and with back/forward. The
  inspector does not depend on the hero video loading.
- **F3** Video asset under 2 MB where practical; poster, muted autoplay, inline playback, a pause
  control; `prefers-reduced-motion` shows the poster only.
- **F4** "Watch the demo" is hidden until #21 has a real video link. The primary CTA is above the
  fold on desktop and mobile.

## Subtasks

Each ends with a commit of its own, prefixed `#55.N:`.

- **55.0 Setup:** this spec. Done when committed. Verify: `git log --oneline -1`.
- **55.1 HeroLoop:** composition in `video/`, rendered to `app/public/hero/hero-loop.webm` (and an MP4
  fallback if small enough) plus `hero-poster.jpg`. Done when the files exist and the video is under
  2 MB, or its size is reported. Verify: `ls -l app/public/hero`; `cd video && npm test`.
- **55.2 Front page and routing:** `Landing` component, hash routing in `main.tsx`/`App`, CTA loads the
  recorded example. Done when tests show `/` renders the front page, the CTA reaches the inspector
  with the example, `#/inspect` renders the inspector directly, and back navigation returns.
  Verify: `cd app && npm test`.
- **55.3 Checks:** typecheck, app tests, build, `check-bundle`, wording grep on the new files, a
  mobile and reduced-motion screenshot check. Done when all pass.
- **55.4 Record and mirror:** `AI-USE.md` row (four columns), issue #55 and Notion, PR.

## Not in scope

Verification changes, backend, wallet connection, new product features, Three.js in the app, the
narrated video (#21).
