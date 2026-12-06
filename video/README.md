# Bursar demo video

The ETHGlobal demo video (#21), built with [Remotion](https://www.remotion.dev) and Three.js
(`@remotion/three`). The narration will be the builder's own voice, with no AI voiceover. It is not
recorded yet: the current render is silent, with placeholder timing from the speaker script. Subtitles
highlight each spoken word with a background; once the voice-over is recorded and synced they follow
the recording.

- Speaker script: [`SPEAKER-SCRIPT.md`](SPEAKER-SCRIPT.md), generated from
  [`src/script/segments.ts`](src/script/segments.ts), which is the single source for what is said,
  what the subtitles show, and when each visual beat happens.
- Spec: [`docs/specs/21-demo-video.md`](../docs/specs/21-demo-video.md).
- Visuals use only the app screenshots in [`app/e2e/screenshots/`](../app/e2e/screenshots) and the
  recorded agent run in [`mcp/evidence/agent-transcript-d65a7e4.json`](../mcp/evidence/agent-transcript-d65a7e4.json).
  Recorded material is labelled as recorded local-fork evidence (Base fork block 65,890,000).

## 1. Install

```bash
cd video
npm ci
```

## 2. Record

Read `SPEAKER-SCRIPT.md` aloud, in one file or segment by segment joined into one file, with
nothing sped up. Small deviations are fine. Save it anywhere, for example `~/bursar-voice.wav`.

## 3. Sync the subtitles and visuals to the recording

Either transcribe locally with whisper.cpp (downloads whisper.cpp and the `medium.en` model, about
1.5 GB, into `video/.whisper/` on first run):

```bash
npm run sync -- --audio ~/bursar-voice.wav
```

or import a word-timed transcript from another tool (Remotion `Caption[]`, OpenAI `verbose_json`
with word timestamps, ElevenLabs Scribe, WhisperX):

```bash
npm run sync -- --words transcript.json --no-audio      # subtitles only; add the voice in an editor
```

The sync step keeps the script's words and takes only the timing from the transcript. It prints
how many words it matched, which script words it did not hear as written (their timing is
interpolated), each segment's start, and the video length (it warns outside 2:00 to 4:00). Every
scene start and visual cue moves with the voice.

If you change a line of the script after syncing, run `npm run script:md`, re-record that part if
the words changed, and re-align without transcribing again:

```bash
npm run sync -- --words sync/transcript.json
```

Shift everything if the subtitles run early or late: `--offset-ms 150` (or a negative number).

## 4. Preview and render

```bash
npm run studio        # preview in the browser
npm run stills        # one still per visual cue, in out/stills/
npm run render        # preview render, any timing: out/bursar-demo.mp4
npm run render:submission   # the submission video: out/bursar-demo-submission.mp4
npm run render:720    # 1280×720 if a smaller file is needed
```

`npm run render:submission` (or `npm run check:submission` for the checks alone) refuses to
render unless a recording is synced, the script has not changed since the sync, the narration file
exists, the length is 2:00 to 4:00, the word timing is in order and every scene starts after the
previous one; afterwards it checks that the MP4 has an audio track and is within 2:00 to 4:00.

After a sync, `src/timing/synced.json` and `sync/` are local state that reference your git-ignored
recording; the sync step marks `synced.json` skip-worktree so it is not committed by accident.

Until a recording is synced, the video uses placeholder timing from the planned timeline
(3:49 with no voice, including a 4 second tagline hold), so the visuals and subtitles can be reviewed before recording.

If Remotion cannot download its headless browser, point it to a local Chrome or Chromium:
`npm run render -- --browser-executable=/path/to/chrome`.

## Live presentation (click-through)

The same scenes as the video, advanced by the presenter: each click plays one step's animation at
normal speed, then waits. Subtitles are off (you speak live); speaker notes show what to say.

```bash
npm run present          # http://localhost:5174
npm run present:build    # static copy in out/presenter/ (serve it over http, not file://)
```

Next: click, →, ↓, Space, PageDown (most clickers) · Back: ←, ↑, PageUp · Home/End · N: notes ·
F: fullscreen · S: subtitles · H: live hero on/off · L: interactive demo on/off.

**Interactive demo — recorded local-fork evidence.** After the Test section, the next click shows the real Bursar app inside the
presentation, with speaker notes on what to click (the recorded local-fork cases: the demo Safe, a
control's decoded record, revocation or drift, and the unsupported periodic refill). "Back to
slides" or → returns to the deck; "Open in a new tab" is there if the app cannot be framed. The app
URL is, in order: `?app=<url>` on the presenter's address, the URL typed in the notes panel (kept in
this browser), `VITE_BURSAR_APP_URL` at build time, else `http://localhost:5173/#/inspect`, the app's own dev
server. Start it in a second terminal first:

```bash
cd app && npm ci && npm run dev    # http://localhost:5173
```

Until the demo Safe is deployed on public Base (#9), "Inspect role" on the example address reads
public Base and finds no demo Safe; show the recorded cases. Do not present them as a public Base
deployment or as live execution. Opening the demo (by click or L) pauses the presentation; a step
interrupted mid-animation is replayed from its start on the next click. Both dev servers use fixed
ports (`strictPort`): if 5173 or 5174 is taken, they stop with an error instead of moving. Steps are the script's visual cues (`[[cue]]` in `segments.ts`), so
the presentation and the video stay in step.

**Live hero (#21.17).** After the Test section the next click first opens the live #57 scene, the
same Three.js scene as the front page with video-sized type and the line "Recorded local-fork
execution · Base fork block 65,890,000". Keys 1 to 5 jump to the evidence states (1 allowance
0.05 WETH, 2 0.08 WETH rejected in simulation, 3 0.01 WETH authorized in simulation, 4 executed
through Zodiac Roles, 5 +15.485792 USDC and 0.04 WETH remaining); P plays or pauses; → continues to
the interactive demo; H opens or closes it at any step. Without WebGL, if the WebGL context is lost,
or with `?offline=1`, it plays `presenter/public/hero3d-video-1080p.mp4` from local files. The
presentation needs no network (fonts and the video are bundled); only the interactive demo needs the
app's dev server. Check: `npm run present:build && npm run check:hero-slide`.

## Three.js hero clip (#21.15)

The Test segment's agent part shows the #57 hero, driven by the narration cues. The same scene as a
stand-alone 20-second clip, 1920×1080 at 30 fps:

```bash
npm run render:hero3d:video   # video settings -> presenter/public/hero3d-video-1080p.mp4 (presenter fallback)
npm run render:hero3d         # front-page settings -> out/hero3d-web-1080p.mp4
```

`reference/bursar-hero3d-1080p.mp4` is the first export, approved on 6 Dec and kept unchanged as
the reference (sha256 `da2980ca2d0723b64cbfbf8ce25a9e01b118fd5ea719e7ccdc48bfd0d77ba2ad`). The
scene module is `../app/src/hero/scene.ts`; `three` resolves to this project's copy.

## Optional sound design (#21.19)

Five short effects, synthesised by `scripts/gen-sfx.ts` (no samples, no third-party audio; running
`npm run sfx` again writes identical files to `public/sfx/`): proposal, rejection, authorization,
execution and settlement, on the Test segment's existing cues (`src/Sfx.tsx`). No music and no extra
voice; the narration stays dominant (effects peak at -12 dBFS in the files and play 14 dB lower).
They are **off by default**: in `npm run render`, the studio preview, the presenter and the website.

```bash
npm run render:submission       # narration only        -> out/bursar-demo-submission.mp4
npm run render:submission:sfx   # narration + effects   -> out/bursar-demo-submission-sfx.mp4
```

Both exports are normalized in two passes to -15 LUFS integrated, -1.5 dBTP, and the script fails
if the result is outside -16 to -14 LUFS or above -1 dBTP. Listen to both; the narration-only file
is the default. If your recording is very quiet, the effects sit relatively higher: lower
`SFX_GAIN_DB` in `src/Sfx.tsx`.

## 5. Checks

```bash
npm test              # timeline, wording rules, approved closing narration, alignment
npm run typecheck
npm run check:hero-slide   # after npm run present:build; live hero slide, offline
```

## Accuracy notes for review

- Evidence shown is Level C: recorded on a local fork of Base (block 65,890,000), not a public Base
  deployment. Controls were simulated from the agent's address, not signed by the agent's key.
- The agent shown is the deterministic demo agent (no language model) over the MCP server's two
  read-only tools; its lines are taken from the recorded transcript.
- The closing narration is the approved text in `docs/decisions.md`; a test checks it word for word.
