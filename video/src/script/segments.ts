/**
 * The speaker script: the single source of truth for what is said, what the subtitles show and
 * when each visual beat happens.
 *
 * - `text` is read aloud exactly as written. Subtitles show this text, not a transcript, so the
 *   spelling of names (Zodiac, WETH, Permit2) and the wording rules (CLAUDE.md) hold.
 * - `[[cue]]` marks the word that follows it. Scenes ask for a cue's time (`useCue('cue')`), so
 *   every visual change follows the recorded voice once `npm run sync` has run.
 * - `plannedStart`/`plannedEnd` (seconds) follow the approved timeline (submission draft v0.3,
 *   section 5), stretched to about 140 words per minute after the video review of 6 Dec: narration
 *   ends at 3:45 and the tagline holds 4 s, so 3:49 in total. They drive placeholder timing until the
 *   real recording is synced.
 * - `notes` are delivery and on-screen notes for the builder; they are not subtitled.
 *
 * `npm run script:md` regenerates SPEAKER-SCRIPT.md from this file.
 */

export type SceneId = 'problem' | 'inspect' | 'test' | 'understand' | 'change' | 'close';

export type Segment = {
  id: string;
  scene: SceneId;
  title: string;
  plannedStart: number;
  plannedEnd: number;
  text: string;
  notes: string;
};

export const SEGMENTS: Segment[] = [
  {
    id: 'problem',
    scene: 'problem',
    title: '1. Problem: delegated authority needs evidence',
    plannedStart: 0,
    plannedEnd: 25,
    text:
      'Teams are starting to give AI agents real money. [[vault]]An agent can hold a role on a Safe treasury ' +
      'that lets it swap tokens without asking anyone. [[question]]But who checks what that role actually allows? ' +
      'The rules live in onchain conditions that are hard to read. [[evidence]]Delegated authority needs evidence ' +
      'that people can understand. [[title]]This is Bursar.',
    notes:
      'Calm, unhurried. On screen: 3D treasury, agent orbiting inside its role boundary, then the Bursar title.',
  },
  {
    id: 'inspect',
    scene: 'inspect',
    title: '2. Inspect: the role, its permitted actions and the authorized input',
    plannedStart: 25,
    plannedEnd: 67,
    text:
      'Bursar reads a Safe\'s Zodiac Roles configuration at one block, and answers in plain words: ' +
      '[[what]]what can this agent do? [[policy]]Here, the agent may swap WETH for USDC through the Uniswap ' +
      'Universal Router, in one pool, [[recipient]]with the Safe as the only recipient. [[budget]]Its authorized input is ' +
      '0.05 WETH in total, with no refill. [[preset]]Behind that sentence, Bursar compares the supported role ' +
      'configuration exactly against a documented preset: target, function, operation type, token pair, recipient ' +
      'and allowance. [[matches]]A matching configuration is reported as matches preset. [[mismatch]]A recognized ' +
      'difference produces a permission mismatch. [[unknown]]Unsupported or unreadable configurations remain unknown.',
    notes:
      'Say "zero point zero five WETH". On screen: recorded demo screenshot (Level C, local fork), then the ' +
      'preset fields and the three possible configuration outcomes.',
  },
  {
    id: 'test',
    scene: 'test',
    title: '3. Test: authorized and prohibited controls, and the agent',
    plannedStart: 67,
    plannedEnd: 133,
    text:
      'A matching configuration is not enough on its own, so Bursar tests it. [[controls]]It runs six controls ' +
      'from the agent\'s address at the same block. [[positive]]One authorized swap, which should succeed. ' +
      '[[negatives]]And five that should fail: a token transfer, a changed recipient, a swap over the allowance, ' +
      'a token approval, and an unapproved token. [[decoded]]In this recorded run, every expected rejection has a ' +
      'decoded reason. Over the allowance? ' +
      'Rejected by Roles: AllowanceExceeded. [[inconclusive]]A failure Bursar cannot explain is shown as ' +
      'inconclusive, never as a pass. [[simulated]]These controls were simulated from the agent\'s address on a ' +
      'local fork of Base, not signed by the agent\'s key. ' +
      '[[agent]]Agents can ask Bursar too, through an MCP server with two read-only tools. [[plan]]This ' +
      'deterministic demo agent, with no language model, checks its plan first. [[rejected]]Bursar answers that ' +
      '0.08 WETH would exceed the allowance. [[revised]]The agent revises to 0.01 WETH, [[swap]]swaps once, ' +
      '[[stop]]and then stops, because its target is met.',
    notes:
      'The busiest segment: about 65 seconds. Say "zero point zero eight" and "zero point zero one". ' +
      'On screen: the six controls, one decoded record, then about 15 seconds of the recorded agent run.',
  },
  {
    id: 'understand',
    scene: 'understand',
    title: '4. Understand: three separate findings and the evidence boundaries',
    plannedStart: 133,
    plannedEnd: 168,
    text:
      'Bursar keeps three findings separate. [[one]]One: does the configuration match the preset? ' +
      '[[two]]Two: what did each execution test show? [[three]]Three: is this a verified bounded role? ' +
      '[[and]]Only when the configuration matches, every required test has the expected outcome with an ' +
      'established reason, and the required scope checks are complete, is the role verified within scope. [[scope]]And the scope is narrow on purpose: one ' +
      'role, at one block. It is not wallet-wide assurance. [[outside]]Paths Bursar does not check are listed as ' +
      'outside the verified scope.',
    notes: 'On screen: three 3D panels that combine into "verified within scope", then the scope boundary.',
  },
  {
    id: 'change',
    scene: 'change',
    title: '5. Revocation and drift (recorded evidence)',
    plannedStart: 168,
    plannedEnd: 193,
    text:
      'A verification is only current for the block it was read at. [[recorded]]These are recorded runs on a ' +
      'local fork. [[revoke]]When the owner revokes the agent\'s membership, the same swap that succeeded before ' +
      'is rejected: NoMembership. [[drift]]When the owner raises the allowance from 0.05 to 0.10 WETH, the ' +
      'configuration no longer matches the preset. [[noLonger]]The earlier verification no longer applies.',
    notes:
      'Say "zero point one zero". On screen: revocation and drift before-and-after, labelled recorded, local fork.',
  },
  {
    id: 'close',
    scene: 'close',
    title: '6. Architecture, limits and closing',
    plannedStart: 193,
    plannedEnd: 225,
    text:
      '[[limits]]Bursar does not certify wallet security or protect against trading losses, and unsupported ' +
      'configurations remain unverified. ' +
      '[[safe]]Safe holds the funds. [[roles]]Zodiac Roles enforces the permissions. [[uniswap]]Uniswap provides ' +
      'the financial action. [[bursar]]Bursar brings configuration inspection, reproducible execution tests and ' +
      'explicit verification criteria together in one workflow, [[mcp]]accessible to both treasury operators and ' +
      'autonomous agents through MCP. [[changes]]When permissions change, earlier verification no longer applies. ' +
      '[[tagline]]Bursar. Verify before you delegate.',
    notes:
      'From "Safe holds the funds" on, this is the approved closing narration (docs/decisions.md, "Wording for ' +
      'the README, interface and video"); read it word for word. Pause before the tagline.',
  },
];
