# Spec #34: npm package for the Bursar MCP server with one-command npx setup

Sun 6 December 2026. Issue [#34](https://github.com/iam-dev/bursar/issues/34). **Status: planning record. D1 to D3 accepted by the builder 6 Dec (scoped package under the builder's npm account; Friday placeholder removed; recorded mode only, local-install fallback kept); implementation and publication deferred. Not evidence of implementation.** Original status: draft,
awaiting the builder's approval and the name decision (D1).** P1, execution order 20.5; first to cut
if time runs short (fallback: the local install already documented in the README). Branch
`task/34-npm-package` from `main` (`8cd26e9`). Timebox: two hours of build work, plus the builder's
publish step.

## Finding that changes the task

`bursar-mcp` is **already taken on npm** by an unrelated project (checked 6 Dec 2026 03:20 CET with
`npm view bursar-mcp`): versions 0.1.0 to 0.3.0, published 28 September to 2 October 2026 by a
different maintainer, described as "MCP server that gives any AI agent a Bursar spending key ... paid
in USDC on Arc", repository `github.com/Dami904/bursar`. The Friday placeholder step in the issue was
not done, and the name cannot be claimed. Publishing under a similar name next to it also risks
confusing users with a different product.

## Decisions for the builder

- **D1 Package name.** Options, all checked as free on 6 Dec 03:20 CET except the scoped one, which
  depends on your npm account:
  1. **`@<your-npm-user>/bursar-mcp`** (recommended): scoped to your account, cannot collide,
     clearly yours. The command becomes `npx -y @<your-npm-user>/bursar-mcp`.
  2. `bursar-verifier-mcp` (free).
  3. `bursar-roles-mcp` (free).
- **D2 Done-when amendment.** Replace "the package name is claimed with a 0.0.1 placeholder on
  Friday" with "the package is published under the name chosen in D1". The rest of the done-when
  stays.
- **D3 Mode shipped.** The package ships **recorded mode only**. Fork mode needs a local anvil
  fork of Base at the pinned block and the repository's Foundry fixtures; it stays a
  repository-only mode and the README says so. An unsupported request still returns "unsupported",
  as today.

## Approach

`mcp/src` imports from `app/src` and `app/record` (recorded evidence, execution mapping) and runs
through `tsx`. A published package cannot reach those paths, so the server is bundled: esbuild
(pinned devDependency) bundles `src/main.ts` and the imported app modules, with the recorded JSON
inlined, into `dist/main.js` with a `#!/usr/bin/env node` banner. Runtime dependencies
(`@modelcontextprotocol/sdk`, `viem`, `zod`) stay external and are installed by npm. No source file
changes behaviour.

## Subtasks

Each ends with a commit of its own, prefixed `#34.N:`.

- **34.0 Setup:** this spec, with D1 to D3 answered by the builder. Done when committed and approved.
- **34.1 Build and bin:** `build` script (esbuild bundle as above), `bin` entry pointing at
  `dist/main.js`, `"private": true` removed, `name` set from D1, `files` limited to `dist`,
  `README.md` and `LICENSE`, `prepublishOnly` runs typecheck, unit tests and build. Done when
  `npm pack --dry-run` lists only those files and `node dist/main.js` starts and waits on stdio.
  Verify: `cd mcp && npm run build && npm pack --dry-run`.
- **34.2 Clean-folder test:** `npm pack` to a tarball, then from an empty temporary folder start it
  with `npx -y <tarball>` through the SDK test client: list both tools, call `bursar_inspect` on the
  recorded example and `bursar_test_action` on one recorded control and one unmatched action
  (expects "unsupported"). Done when the test passes and its output is saved to
  `docs/spikes/34-clean-folder.txt`. Verify: `cd mcp && npx vitest run test/package`.
- **34.3 Documentation:** `mcp/README.md` (the npm page): what it is, recorded-mode scope, the
  client config block, the wording rules' limits. Root README "Agent integration": the npx config
  block and the existing local-install fallback. Done when both are written and the wording test
  from #16.1 passes on them if it exists.
- **34.4 Publish (builder only):** the builder runs `npm publish --access public` from `mcp/` with
  their own npm account and two-factor authentication. Claude Code does not publish and holds no npm
  token. Done when `npm view <name> version` shows the version.
- **34.5 Verify the published package:** from a clean folder, `npx -y <name>` through the SDK test
  client, same calls as 34.2. Done when it passes and the output is appended to
  `docs/spikes/34-clean-folder.txt`.
- **34.6 Record and mirror:** `AI-USE.md` row, issue #34 checklist, Notion task, PR.

## Result

To be filled in as subtasks complete.
