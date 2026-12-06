# Bursar demo video: speaker script

Generated from `src/script/segments.ts` by `npm run script:md`; edit that file, not this one, so the
subtitles match what you say. Read it in your own voice at about 140 to 150 words per minute.
Total: 522 words: 3:29 at 150 wpm, 3:44 at
140 wpm, 4:01 at 130 wpm. The rendered video adds a 4 second tagline
hold, so aim for 3:40 to 3:50 in total; the maximum is 4:00. The planned timeline below ends at
3:45. Never speed the recording up: trim words instead.

Recording tips: one take per segment is fine (pause two seconds between segments and cut later, or
record them in one file). A quiet room, the microphone a hand's width away, 48 kHz WAV.
Small deviations are fine: the sync step aligns your words to the script and interpolates the rest,
and it lists any words it did not hear as written.

## 1. Problem: delegated authority needs evidence

Planned 0:00 to 0:25 · 57 words

> Teams are starting to give AI agents real money. An agent can hold a role on a Safe treasury that lets it swap tokens without asking anyone. But who checks what that role actually allows? The rules live in onchain conditions that are hard to read. Delegated authority needs evidence that people can understand. This is Bursar.

*Notes:* Calm, unhurried. On screen: 3D treasury, agent orbiting inside its role boundary, then the Bursar title.

## 2. Inspect: the role, its permitted actions and the authorized input

Planned 0:25 to 1:07 · 98 words

> Bursar reads a Safe's Zodiac Roles configuration at one block, and answers in plain words: what can this agent do? Here, the agent may swap WETH for USDC through the Uniswap Universal Router, in one pool, with the Safe as the only recipient. Its authorized input is 0.05 WETH in total, with no refill. Behind that sentence, Bursar compares the supported role configuration exactly against a documented preset: target, function, operation type, token pair, recipient and allowance. A matching configuration is reported as matches preset. A recognized difference produces a permission mismatch. Unsupported or unreadable configurations remain unknown.

*Notes:* Say "zero point zero five WETH". On screen: recorded demo screenshot (Level C, local fork), then the preset fields and the three possible configuration outcomes.

## 3. Test: authorized and prohibited controls, and the agent

Planned 1:07 to 2:13 · 155 words

> A matching configuration is not enough on its own, so Bursar tests it. It runs six controls from the agent's address at the same block. One authorized swap, which should succeed. And five that should fail: a token transfer, a changed recipient, a swap over the allowance, a token approval, and an unapproved token. In this recorded run, every expected rejection has a decoded reason. Over the allowance? Rejected by Roles: AllowanceExceeded. A failure Bursar cannot explain is shown as inconclusive, never as a pass. These controls were simulated from the agent's address on a local fork of Base, not signed by the agent's key. Agents can ask Bursar too, through an MCP server with two read-only tools. This deterministic demo agent, with no language model, checks its plan first. Bursar answers that 0.08 WETH would exceed the allowance. The agent revises to 0.01 WETH, swaps once, and then stops, because its target is met.

*Notes:* The busiest segment: about 65 seconds. Say "zero point zero eight" and "zero point zero one". On screen: the six controls, one decoded record, then about 15 seconds of the recorded agent run.

## 4. Understand: three separate findings and the evidence boundaries

Planned 2:13 to 2:48 · 84 words

> Bursar keeps three findings separate. One: does the configuration match the preset? Two: what did each execution test show? Three: is this a verified bounded role? Only when the configuration matches, every required test has the expected outcome with an established reason, and the required scope checks are complete, is the role verified within scope. And the scope is narrow on purpose: one role, at one block. It is not wallet-wide assurance. Paths Bursar does not check are listed as outside the verified scope.

*Notes:* On screen: three 3D panels that combine into "verified within scope", then the scope boundary.

## 5. Revocation and drift (recorded evidence)

Planned 2:48 to 3:13 · 60 words

> A verification is only current for the block it was read at. These are recorded runs on a local fork. When the owner revokes the agent's membership, the same swap that succeeded before is rejected: NoMembership. When the owner raises the allowance from 0.05 to 0.10 WETH, the configuration no longer matches the preset. The earlier verification no longer applies.

*Notes:* Say "zero point one zero". On screen: revocation and drift before-and-after, labelled recorded, local fork.

## 6. Architecture, limits and closing

Planned 3:13 to 3:45 · 68 words

> Bursar does not certify wallet security or protect against trading losses, and unsupported configurations remain unverified. Safe holds the funds. Zodiac Roles enforces the permissions. Uniswap provides the financial action. Bursar brings configuration inspection, reproducible execution tests and explicit verification criteria together in one workflow, accessible to both treasury operators and autonomous agents through MCP. When permissions change, earlier verification no longer applies. Bursar. Verify before you delegate.

*Notes:* From "Safe holds the funds" on, this is the approved closing narration (docs/decisions.md, "Wording for the README, interface and video"); read it word for word. Pause before the tagline.

