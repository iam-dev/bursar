# #21 Demo video (Remotion + Three.js, builder's own voice)

Issue: [#21](https://github.com/iam-dev/bursar/issues/21) (video, P0, never cut) · Branch:
`claude/project-thread-5fm2kj` (the cloud session's assigned branch; the builder may rename it to
`task/21-demo-video`) · Deadline: internal submission Sun 6 Dec 16:00 Amsterdam, with time left to
record.

Current status (6 Dec, #16.7.8): implemented and merged (PR #53, then PR #60 for the hero and
effects). **Update (6 Dec, about 12:25):** the submission render with the builder's own voice
(#21.22, 3:59.6) is uploaded and the project is submitted (#22). The earlier note follows: the
video renders with placeholder timing; the builder's voice-over is not recorded yet,
and the video is not uploaded. The status line below is kept as the historical record.

Status: **draft, started before approval** because of the deadline (builder request in the project
chat, 5 Dec about 23:48: "create a video presentation using threejs and remotion ... add subtitle with
background on the word ... also write speaker scripts"). The builder reviews this spec together with
the PR. This is a documented exception for the deadline, not a new standard: later tasks keep the
spec-first workflow (PR 53 review, F10).

## Goal

A 2 to 4 minute demo video (target 3:40 to 3:50 after the 6 Dec review; placeholder cut 3:49; at least 720p, never sped up), narrated by the builder in
their own voice (no AI voiceover). Visuals are built in Remotion, with Three.js scenes through
`@remotion/three`, and use the real app screenshots in `app/e2e/screenshots/`. Subtitles highlight
each spoken word with a background, timed to the builder's real recording.

Timeline (submission draft v0.3, section 5): problem 0:00 to 0:25 · inspect 0:25 to 1:05 · test,
with about 15 s of the deterministic MCP agent, 1:05 to 2:10 · three findings 2:10 to 2:45 ·
revocation and drift (recorded) 2:45 to 3:10 · architecture, limits, "Bursar. Verify before you
delegate." 3:10 to 3:30. As implemented after the 6 Dec review (about 140 words per minute): 0:00 to
0:25 · 0:25 to 1:07 · 1:07 to 2:13 · 2:13 to 2:48 · 2:48 to 3:13 · 3:13 to 3:45, then a 4 s tagline
hold: 3:49 with placeholder timing. With a recording, the length follows the voice and the
submission render enforces 2:00 to 4:00.

Accuracy rules for the video: Level C recorded local-fork evidence (Base fork block 65,890,000), not
a public Base deployment; controls simulated from the agent's address, not signed by the agent's key;
the agent is deterministic, no LLM; the live-* screenshots are local-fork reads in development mode
(not used in this cut); CLAUDE.md wording rules; the closing narration is the approved text in
`docs/decisions.md`.

## Design

- One source of truth for the words: `video/src/script/segments.ts`. Subtitles show the script text
  (spelling and wording rules hold), not a raw transcript. `[[cue]]` markers tie each visual beat to a
  spoken word.
- Timing: until the recording exists, placeholder timing spreads each segment over its planned
  window. After recording, `npm run sync` transcribes the voice (whisper.cpp through
  `@remotion/install-whisper-cpp`) or imports a word-timed transcript, aligns it to the script, and
  writes `video/src/timing/synced.json`. Scene starts and every cue then follow the voice; the video
  length follows the recording.
- Re-sync is one command and needs no re-transcription after a script edit (the transcript is kept in
  `video/sync/transcript.json`).

## Review of the placeholder cut (6 Dec, builder's external review: approved with changes)

Applied as #21.8, without new features: script wording (the supported role configuration compared
exactly; a recognized difference is a permission mismatch, unsupported or unreadable is unknown;
"in this recorded run, every expected rejection has a decoded reason"; scope checks named in the
verification condition); Bursar named on screen within the first 10 seconds; the agent's key
permission values large; the six control results and "6/6" as the main Test visual; a four-step
agent decision panel beside the terminal; before-and-after cards for revocation and drift; the
tagline held 4 seconds without fading. Timeline stretched to about 140 words per minute: narration
ends at 3:45, video 3:49 with placeholder timing.

## Subtasks

| # | Subtask | Done when | Verify |
| --- | --- | --- | --- |
| #21.1 | This spec | Committed | `git log --oneline -- docs/specs/21-demo-video.md` |
| #21.2 | Speaker script | `segments.ts` holds six segments matching the timeline; `video/SPEAKER-SCRIPT.md` generated from it; a test fails on banned words and checks the approved closing narration verbatim | `cd video && npm test` |
| #21.3 | Remotion + Three.js scaffold and render pipeline | `npm run still` renders a 1920×1080 frame with a WebGL scene | `cd video && npm run typecheck && npm run still` |
| #21.4 | Word timing and karaoke subtitles | Placeholder timing for every script word; subtitle pages follow sentences; the spoken word has a background highlight | `npm test` (timing tests) and stills |
| #21.5 | Scenes | Six scenes, each with the evidence label where recorded material is shown; screenshots only from `app/e2e/screenshots/` | stills at each scene |
| #21.6 | Sync tool | `npm run sync` aligns a transcript (audio through whisper.cpp, or a word-timed JSON) to the script; the alignment test passes on a synthetic transcript with misheard, missing and extra words | `npm test` |
| #21.8 | Review changes (above) | Stills reviewed for each changed scene; tests pass; re-rendered | `npm test`, `npm run stills`, `npm run render` |
| #21.9 | Click-through presentation (builder request, 6 Dec) | `npm run present` shows the same scenes; each click plays one cue's animation and stops; speaker notes per step; checked in headless Chromium | `npm run present:build` |
| #21.10 | PR 53 review fixes F1 to F9 | Narration separate from subtitles (presenter silent); stale sync drops audio; interpolation bounded and ordered; saved transcripts keep tokenization; transcript and offset validation; `npm run render:submission` refuses placeholder, stale, silent or out-of-limit timing and checks the MP4 for audio; `sync/` ignored; synced state kept local | `npm test` (regression tests), `npm run check:submission` |
| #21.11 | Live demo step in the presentation (builder request, 6 Dec) | After the Test section, one click shows the running app (configurable URL, default the app's local dev server `http://localhost:5173/`), with click-by-click notes and a way back to the slides; checked in headless Chromium against the running app | `npm run present:build` |
| #21.12 | PR 53 follow-up review F11 to F16 | Opening the demo pauses the presentation and an interrupted step replays; visible label "Interactive demo — recorded local-fork evidence"; fixed ports with strictPort; scene windows validated in rendered frames; PR description current; rehearsal passes | `npm test`, `node scripts/rehearse-demo.cjs` |
| #21.22 | Submission render from the builder's recording (6 Dec) | Pauses over 0.35 s shortened (nothing sped up), one longer pause kept after "swaps once" for the 3 s hero result; transcribed with Whisper medium.en (faster-whisper, word timing), synced 482/522 words, 3:59.6, submission checks pass, MP4 has audio, face circle shown; the recording and synced state stay local (not committed) | `npm run check:submission`, `npm run render:submission` |
| #21.7 | Test render, README and AI-use log | A full placeholder render at 1080p exists and has been checked; `video/README.md` explains record → sync → render; AI-USE.md row | `npm run render` |

No FEEDBACK.md subtask: this task does not change the Uniswap integration.

## Builder steps (not Claude's)

Record the voice from `video/SPEAKER-SCRIPT.md`, run `npm run sync -- --audio <file>`, check the
studio preview, render, and upload. Review the visuals for accuracy before submission.
