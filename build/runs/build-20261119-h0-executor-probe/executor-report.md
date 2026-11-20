# H0-03 executor report — Codex Desktop on native Windows

## Observed environment

- Platform: Windows NT `10.0.26200.0`, AMD64.
- Shell observed by the probe: PowerShell `7.6.9`.
- Executor candidate: Codex Desktop collaboration runtime.
- Client build/version: not exposed to this probe; recorded as `unknown`.

## Observed delegation behavior

| Capability | Result | Evidence |
|---|---|---|
| Distinct specialists | Observed | `/root/architecture_probe`, `/root/engineering_probe`, and `/root/failure_probe` had separate roles and tasks. |
| Dispatch and return | Observed | Coordinator spawned each specialist and received its terminal report. |
| Artifact references | Observed | The two readers returned conclusions tied to their different fixture files. |
| Controlled failure | Observed | The failure specialist executed a nonexistent command; PowerShell returned exit code `1`. Its Harness delegation is persisted as `failed`. |
| Wait/result association | Observed | Each terminal result is linked to a durable delegation record and append-only event. |
| Resume | Observed | Fresh `/root/resume_probe` reconstructed outcomes from artifacts only. |
| Interrupt | Observed | `/root/interrupt_probe` was running, then interrupted by the coordinator and observed as `interrupted`. |
| Tool inventory/inheritance | Partial | Agents demonstrated file-read and terminal-command use. The host did not expose an authoritative per-agent tool inventory to the probe. |
| Filesystem isolation enforcement | Not proven | The probe declared `read_only` and no specialist wrote files, but no host-enforced isolation boundary was demonstrated. |
| Nested delegation | Not tested | Out of scope for the initial probe. |
| Parallelism | Not tested | The initial probe used serial, conflict-free delegation. |

## Interpretation

The initial Codex Desktop/Windows adapter is `smoke_verified_with_gaps`: it supports observed distinct delegation, return, failure evidence, interruption, and artifact-only resumption. It must expose the gaps above in its later capability profile. It is not a claim that every isolation, tool, or platform guarantee is enforced by the host.

## Production boundary

This probe used only a synthetic Harness fixture. It did not access a target project, configure any external provider, or perform a production action.
