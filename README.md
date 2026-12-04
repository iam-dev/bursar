<h1 align="center">Bursar</h1>

<p align="center">
  <strong>Financial permission verification for autonomous agents.</strong>
</p>

<p align="center">
  <em>Verify before you delegate.</em>
</p>

---

## Know what your agent can do with your treasury.

Bursar helps treasury operators and agent developers inspect deployed financial permissions, test supported restrictions, and understand what has been verified and what remains unverified.

Permission systems define what an agent should be allowed to do. Bursar examines what those permissions actually authorize.

## Where Bursar fits

<table>
  <tr>
    <td width="50%" valign="top"><img src="docs/assets/where-bursar-fits.svg" width="100%" alt="Where Bursar fits" /></td>
    <td width="50%" valign="top"><img src="docs/assets/illustrative-prototype-v2.svg" width="100%" alt="Illustrative Bursar prototype: fictional inspect, test and understand results ending in not verified" /></td>
  </tr>
</table>

<p align="center">
  <em>Conceptual architecture and illustrative prototype. All example values and test outcomes are fictional.</em>
</p>

Bursar complements existing permission infrastructure rather than replacing it, combining permission inspection, targeted execution testing and understandable evidence into a focused verification workflow.

## Inspect. Test. Understand.

| Inspect | Test | Understand |
| --- | --- | --- |
| What can my agent do, and how much can it spend? | Do the supported restrictions behave as intended? | What has been verified, and what remains unverified? |
| Deployed permissions and authorized input. | Positive and negative execution controls. | Evidence, limitations and inconclusive results. |

## Technology stack

| Technology | Purpose |
| --- | --- |
| [Safe](https://safe.global/) | Treasury and smart account |
| [Zodiac Roles](https://www.zodiac.eco/) | Permission configuration and enforcement |
| [Uniswap](https://uniswap.org/) | Authorized swap integration |
| [Base](https://base.org/) | Deployment network |
| [Foundry](https://getfoundry.sh/) | Fork testing and permission validation |

## Development status

**Under active development for ETHGlobal Agentic Markets — December 3–6, 2026.**

The planned prototype focuses on verifying one supported deployed role on Base.

### Planned

- [ ] Authorized swap — positive control
- [ ] Unauthorized transactions — negative controls
- [ ] Exact-match permission configuration verification
- [ ] Decoded restriction failure reasons
- [ ] Cumulative allowance testing
- [ ] Supported role inspection
- [ ] Permission drift detection
- [ ] Role revocation demonstration
- [ ] Working deployment and user interface

## Built around evidence, not assumptions.

Bursar distinguishes between three separate findings:

| Evidence | Question |
| --- | --- |
| Configuration match | Does the deployed role match the supported permission preset? |
| Execution-test evidence | Do supported actions and restrictions behave as expected? |
| Overall role verification | Is there sufficient evidence to verify the inspected role within scope? |

A matching configuration alone is not proof of execution behavior. Missing or inconclusive evidence must not produce a verified result.

## Limitations

Bursar does not certify wallet security, guarantee against trading losses or replace permission enforcement.

Verification is limited to the inspected role, supported restrictions and observed evidence at the inspected block.

Authorized input is not a maximum-loss estimate. Unsupported configurations and unexamined authority paths remain unverified.

## Documentation

| Document | Description |
| --- | --- |
| [Why Bursar?](docs/WHY-BURSAR.md) | Product rationale, competitive differentiation and validation criteria |
| [Project context](CLAUDE.md) | Engineering requirements, frozen scope and execution plan |
| [AI-use disclosure](AI-USE.md) | Transparent record of AI assistance |

## Why the name Bursar?

A bursar is traditionally responsible for overseeing an institution's financial affairs.

Bursar brings that same principle of oversight to autonomous agents: delegating financial decisions should not mean giving up visibility.

## License

[MIT License](LICENSE)

---

<p align="center">
  <strong>Verify before you delegate.</strong>
</p>

<p align="center">
  <sub>Built for ETHGlobal Agentic Markets 2026.</sub>
</p>
