# ETHGlobal submission images

Made on 6 December 2026, after kickoff, by Claude Code at the builder's request. No pre-kickoff
artwork is used: the cover and logo are new HTML renders using the app's own wordmark style
(`app/src/styles.css`, Inter SemiBold, navy `#102b46`) and evidence-state colours.

| File | Form field | Content |
| --- | --- | --- |
| `logo-512-wordmark.png` | Logo (512 × 512) | "Bursar" wordmark on navy; alternative: `logo-512-monogram.png` |
| `cover-1920x1080.png` | Cover (16:9) | Tagline, Inspect · Test · Understand, agent → Bursar → rejected / authorized |
| `01-hero-animation.png` | Screenshot | Landing animation (recorded local-fork evidence, labelled in the app) |
| `02-three-findings.png` | Screenshot | Inspector: configuration, execution evidence and role verification as separate findings |
| `03-execution-controls.png` | Screenshot | One authorized swap and five expected rejections with decoded Roles reasons |
| `04-decoded-rejection.png` | Screenshot | Over-allowance control expanded: `ConditionViolation(AllowanceExceeded)` and the raw record |
| `05-revocation.png` | Screenshot | Revocation: verified before, owner transaction, swap rejected after (`NoMembership`) |
| `06-permission-drift.png` | Screenshot | Drift: allowance raised to 0.10 WETH, configuration no longer matches the preset |
| `07-agent-evidence.png` | Screenshot (spare) | Recorded agent run: 0.08 WETH rejected, 0.01 WETH executed |

All screenshots are of the recorded (Level C) demonstration on a local fork of Base; none shows a
public deployment. Each is a tight capture of the content column at 2× scale, padded to 16:9 and
scaled to 1920 × 1080.

Reproduce: start `npx vite --port 5179` in `app/`, then run `src/capture3.cjs` and `src/render.cjs`
with Playwright from a scratch directory (the padding to 16:9 was done with Pillow).
