# Codex Desktop on native Windows — capability probe

## Status

`smoke_verified_with_gaps` — the synthetic H0-03 host probe observed the
required delegation and recovery path. The executable adapter is available as
a host-bridge contract; no Node process is claimed able to invoke Codex
collaboration directly without that host bridge.

## Documentation evidence

Official OpenAI multi-agent documentation was checked on 2026-11-19. It describes distinct subagents with bounded context, coordinator actions to create/message/wait/interrupt, shared filesystem access through the configured environment, and event-stream visibility of delegation. The feature is documented as beta for the Responses API.

Source: [OpenAI Multi-agent guide](https://developers.openai.com/api/docs/guides/responses-multi-agent).

Documentation establishes an available mechanism, not support by this Harness. The probe below must observe behavior in this Codex Desktop/Windows host and record the exact client/runtime information.

## Declared capability matrix

| Capability | Status | Evidence required before support claim |
|---|---|---|
| Distinct specialist delegation | `observed` | Three distinct specialist identities returned role-specific task records. |
| Result association and wait | `observed` | Coordinator persisted each terminal result against its delegation ID. |
| Controlled failure handling | `observed` | A specialist ran a nonexistent command; exit code `1` was persisted as `failed`. |
| Shared artifact references | `observed` | Specialists read assigned fixture files without relying on private conversation history. |
| Tool inheritance/scope | `partial_observed` | File-read and terminal-command use observed; authoritative inventory unavailable. |
| Cancellation/interrupt | `observed` | A running specialist was interrupted and observed as `interrupted`. |
| Session resume | `observed` | A fresh coordinator reconstructed the run from persisted records only. |
| Native Windows operation | `observed_with_gap` | Windows NT version, PowerShell version, paths, and commands observed; client version unavailable. |
| Parallelism | `not_tested` | Serial delegation used intentionally to avoid shared-write contention. |

## Probe contract

Run in a synthetic fixture only, under a dedicated `H0-03` run directory. The coordinator must create a delegation record before each call and serialize writes to shared artifacts.

1. Record executor/client version, OS version, workspace path, configured model, available collaboration actions, filesystem scope, network/approval controls, and any visible tool inheritance behavior.
2. Create two read-only fixture tasks with distinct role instructions: `architecture-evidence-reader` and `engineering-evidence-reader`. Each returns a structured report naming its input artifact.
3. Create one controlled failure task with an instruction to return an explicit failure without editing files. Record it as `failed` and preserve its diagnostic output.
4. Verify the coordinator can wait for every task and associate the terminal result with the delegation record.
5. End the coordinator session. Start or simulate a new coordinator context that reconstructs the run from `run.yaml`, delegation records, event log, and handoff; record whether it can distinguish success from failure without chat history.
6. If the host exposes an interrupt/cancel control, run a bounded task and record its terminal state. If unavailable, report `unsupported`—do not fabricate a result.

## Pass criteria

The adapter advanced to `smoke_verified_with_gaps` after observing the required delegation, failure, interruption, and artifact-only resume path. Missing or ambiguous capability remains reported as `unsupported`, `degraded`, `unknown`, or `not_tested`; the result does not establish host-enforced isolation or parallelism.

## Known constraints

- This Harness must not use same-context persona switching as a fallback for specialist delegation.
- The actual Codex collaboration policy may restrict spawning unless a user explicitly requests delegation. Such a host policy is an observed adapter constraint and must be recorded, not worked around.
- The documentation does not establish Windows support, exact client behavior, persistence, or security isolation for this specific installation.
- The executable adapter at `src/adapters/codex-desktop/windows-executor.mjs`
  accepts dispatch only after the bridge proves a separate context and matching
  delegation identity. Its capability report truthfully says
  `host_bridge_unavailable` when no bridge is attached.
