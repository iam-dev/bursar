# #21 follow-up: the live Three.js hero in the demo video and the presentation

Status: **approved by the builder on 6 Dec (about 04:30) with amendments A1 to A3 below**: D1 = A (full-size hero, compact evidence strip kept), D2 = yes, D3 = no 4K master. Branch `task/21-hero3d-video` from `main` at `9e27dc1`
(PR #59 merged, #57 closed). Timebox about 2.5 hours. Presentation only: no change to the inspector,
the verification engine, the MCP server, the recorded evidence or the front-page design.

## Why

The builder's review of the rendered clip (6 Dec) approved the #57 hero for the submission video and
the presentation, with video-specific refinements: keep the original 1080p export, make the render
reproducible from the repository, reuse the shared scene and `renderAt()`, larger typography for
video and projection, a persistent recorded local-fork disclosure, integration into the narrated
Remotion video, and a presenter slide with manual playback, jumps to key evidence states and an
offline MP4 fallback.

## Constraints found while reading the repository

- **Video length.** The narrated video is 3:49 (`segments.ts`); the submission limit is 2 to 4
  minutes. A separate 20-second hero shot with new narration would make it about 4:09, over the
  limit. The review's suggested narration also repeats what the Test segment already says
  ("Bursar answers that 0.08 WETH would exceed the allowance. The agent revises to 0.01 WETH, swaps
  once, and then stops").
- **The Test segment already has the matching cues**: `[[agent]] [[plan]] [[rejected]] [[revised]]
  [[swap]] [[stop]]` (about 15 seconds). Today it shows the transcript log and a four-step decision
  card over those cues.
- **Website unchanged.** The scene module is shared, so every video option defaults to the current
  front-page behaviour; the hero browser checks (17) and unit tests must still pass unchanged.

## Design

1. **Placement (D1, builder decision).** Recommended: in the Test segment, the hero replaces the
   transcript log and the decision card for the `[[agent]]` to `[[stop]]` cues, driven by the cues
   (scene time 3.2 s at `plan`, 6 s at `rejected`, 9 s at `revised`, 12 s at `swap`, 16 s at `stop`,
   then held without the fade). No narration change, so a recording already made stays valid and
   the length stays 3:49. The tool-call log stays as a small evidence strip under it (block
   numbers, tx hash). Alternative: keep the log and show the hero beside it at half size.
2. **Video adapter, not website changes.** `video/src/components/Hero3DShot.tsx` creates the scene
   with `createHero(stage, { still: false, instant: true, video: {...} })` and calls
   `renderAt(t)` for each Remotion frame (`delayRender` until the scene exists). New optional
   `HeroOptions.video` in `app/src/hero/scene.ts`: label scale (1.35), caption scale (1.2) and path
   emphasis (brighter, slightly thicker simulation and execution paths); absent on the front page.
3. **Disclosure.** A persistent line in the adapter: "Recorded local-fork execution · Base fork
   block 65,890,000" (the existing evidence-label style).
4. **Concluding hold.** The adapter maps any time past 19.3 s to 19.3 s, so the final numerical
   frame stays without fading when it is the last shot.
5. **Shared CSS.** The `.h3-*` rules move from `app/src/styles.css` to `app/src/hero/hero.css`,
   imported by both the app and the video, so the video does not pull in the app's page styles.
   No visual change on the front page.
6. **Reproducible clip.** A Remotion composition `Hero3DClip` (1920×1080, 30 fps, 600 frames) and
   `npm run render:hero3d` (web-identical settings) and `npm run render:hero3d:video` (video
   settings) into `video/out/`. The original export from 6 Dec (`bursar-hero3d-1080p.mp4`,
   1920×1080, 600 frames, sha256 `da2980ca2d0723b64cbfbf8ce25a9e01b118fd5ea719e7ccdc48bfd0d77ba2ad`) is committed unchanged as the reference, never
   upscaled or re-encoded.
7. **Presenter slide.** A "Live hero" step in `npm run present`, after the agent part of the Test
   section and before the interactive demo: the live scene with Play/Pause (Space) and jumps to five
   evidence states (keys 1 to 5: allowance 0.05 WETH, 0.08 proposal rejected in simulation, 0.01
   authorized in simulation, executed through Zodiac Roles, USDC received with 0.04 WETH
   remaining). Without WebGL, or with `?offline=1`, it plays the committed MP4 from local files, so
   it works with no network.

## Builder amendments (6 Dec)

- **A1 Deterministic camera.** The adapter uses a fixed camera with no pointer parallax, and waits
  for fonts, layout and the renderer before any frame is captured.
- **A2 Offline fallback.** The original MP4 stays unchanged as the reference; the presenter's
  offline fallback is the video-specific render (larger type, persistent disclosure).
- **A3 Technical evidence kept.** The compact evidence strip keeps the block numbers, the
  transaction hash and the path to the recorded transcript.

Acceptance also requires: narration, cues and the 3:49 duration unchanged; the presenter tested
fully offline; the 17 website hero browser checks still passing; the final submission export
checked to be 1080p and under four minutes.

## Deviations found during implementation

- **After `[[swap]]` the hero runs in real time.** In the placeholder timing the narration leaves
  about 0.9 s between `[[swap]]` and `[[stop]]`, so pinning 16 s to `[[stop]]` would play the
  execution about four times too fast. The scene reaches 12 s at `[[swap]]` and then plays at
  normal speed to the held result (16 s about 4 s later, held at 19.3 s without the fade).
- **Play/pause is P, not Space**, because Space already advances the presentation.
- **Paths are brighter, not thicker**: WebGL draws lines one pixel wide, so the paths use brighter
  colours and the packets are 25% larger.
- **Label scale follows the smaller of width and height**, because the Test-scene stage is wider
  than 16:9.

- **Review P1 (6 Dec): the result stays readable for at least 3 s.** After `[[swap]]` the execution
  plays in real time when the narration leaves room; otherwise up to twice as fast, so the USDC
  result is on screen at least 3 s before the scene fades. Placeholder timing: 1.88x, 3.0 s. The
  submission render fails if the synced narration leaves less (`heroTiming.ts`).

## Subtasks

| # | Subtask | Done when | Verify |
| --- | --- | --- | --- |
| #21.13 | This spec; original 1080p export committed unchanged | Spec committed; MP4 at `video/reference/bursar-hero3d-1080p.mp4` with the same sha256 and 1920×1080, 600 frames | `sha256sum`, `ffprobe` |
| #21.14 | Shared hero CSS and `HeroOptions.video` | `.h3-*` in `hero.css`; video options default to current behaviour; app unit tests and the 17 hero browser checks pass unchanged | `cd app && npx vitest run && npm run e2e:hero` |
| #21.15 | `Hero3DShot` adapter and `Hero3DClip` composition | `npm run render:hero3d` reproduces the clip at 1920×1080, 600 frames; stills at 7, 11.5, 16 s show larger labels, the disclosure and no overlap | `cd video && npm run typecheck && npm test && npm run render:hero3d` |
| #21.16 | Test segment integration (per D1) | The hero follows the six agent cues in placeholder timing; stills at each cue; the narration and length are unchanged; existing video tests pass | `npm test`, `npm run stills` |
| #21.17 | Presenter slide | The "Live hero" step plays and pauses, keys 1 to 5 jump to the five states, `?offline=1` plays the local MP4; checked in headless Chromium | `npm run present:build` and a scripted check |
| #21.18 | Records | `docs/spikes/21-hero3d-checks.txt`, AI-USE row, README section, #21 issue and Notion checklist | review |

| #21.19 | Optional sound design (builder request, 6 Dec, 15 to 20 minute timebox; the request's requirement list is the spec) | Five generated effects (proposal, rejection, authorization, execution, settlement) on existing Test cues; off by default and in the presenter; narration-only and sound-enhanced submission exports, both normalized to -16 to -14 LUFS and at most -1 dBTP; no music, no extra voice, script and 3:49 unchanged | `npm test`; onsets in a rendered Test segment; loudness pipeline on a stand-in voice |
| #21.20 | Review of 131891c (6 Dec): deviations approved; P1 result readable at least 3 s, P2 paused start and frame drawn before continueRender, P3 exact 3:49 only for placeholder timing, P3 fallback keeps the moment; effects on visual milestones | Tests and checks below pass; render:submission refuses synced timing that leaves the result under 3 s | `npm test`, `npm run check:hero-slide`, app hero browser checks |

No FEEDBACK.md subtask: the Uniswap integration does not change.

## Builder decisions

- **D1 placement**: A (recommended) the hero replaces the log and decision card under the existing
  agent cues; or B beside the log at half size.
- **D2** commit the original 1080p export (about 4.1 MB) to the repository: yes (recommended) / keep
  it outside the repository.
- **D3** 4K master: not in scope unless asked (the review marks it optional).

## Out of scope

Front-page design, verification logic, recorded evidence, new narration, any chain or RPC access.
