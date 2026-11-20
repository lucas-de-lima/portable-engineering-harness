# Codex Desktop on native Windows — capability probe

## Status

`selected_for_validation` — this is an initial adapter candidate, not a supported executor.

## Documentation evidence

Official OpenAI multi-agent documentation was checked on 2026-11-19. It describes distinct subagents with bounded context, coordinator actions to create/message/wait/interrupt, shared filesystem access through the configured environment, and event-stream visibility of delegation. The feature is documented as beta for the Responses API.

Source: [OpenAI Multi-agent guide](https://developers.openai.com/api/docs/guides/responses-multi-agent).

Documentation establishes an available mechanism, not support by this Harness. The probe below must observe behavior in this Codex Desktop/Windows host and record the exact client/runtime information.

## Declared capability matrix

| Capability | Status | Evidence required before support claim |
|---|---|---|
| Distinct specialist delegation | `pending_probe` | Two subagents with distinct IDs and role-specific task records. |
| Result association and wait | `pending_probe` | Coordinator records each delegated result against its task ID. |
| Controlled failure handling | `pending_probe` | A specialist returns a deliberate failure; the coordinator records `failed`, not success. |
| Shared artifact references | `pending_probe` | Specialists read assigned fixture files without relying on private conversation history. |
| Tool inheritance/scope | `pending_probe` | Per-specialist available-tool inventory and filesystem-scope observation. |
| Cancellation/interrupt | `pending_probe` | A bounded task is interrupted or times out and remains recoverable. |
| Session resume | `pending_probe` | A new coordinator reads the persisted run/handoff and resumes safely. |
| Native Windows operation | `pending_probe` | OS/client version, shell, path behavior, and command outcome recorded. |
| Parallelism | `not_required_for_initial_probe` | May be assessed after serial delegation works. |

## Probe contract

Run in a synthetic fixture only, under a dedicated `H0-03` run directory. The coordinator must create a delegation record before each call and serialize writes to shared artifacts.

1. Record executor/client version, OS version, workspace path, configured model, available collaboration actions, filesystem scope, network/approval controls, and any visible tool inheritance behavior.
2. Create two read-only fixture tasks with distinct role instructions: `architecture-evidence-reader` and `engineering-evidence-reader`. Each returns a structured report naming its input artifact.
3. Create one controlled failure task with an instruction to return an explicit failure without editing files. Record it as `failed` and preserve its diagnostic output.
4. Verify the coordinator can wait for every task and associate the terminal result with the delegation record.
5. End the coordinator session. Start or simulate a new coordinator context that reconstructs the run from `run.yaml`, delegation records, event log, and handoff; record whether it can distinguish success from failure without chat history.
6. If the host exposes an interrupt/cancel control, run a bounded task and record its terminal state. If unavailable, report `unsupported`—do not fabricate a result.

## Pass criteria

The adapter can advance from `selected_for_validation` to `smoke_verified` only if every mandatory row has observed evidence, including an explicit failure path and successful state reconstruction. Missing or ambiguous capability is reported as `unsupported`, `degraded`, or `unknown`.

## Known constraints

- This Harness must not use same-context persona switching as a fallback for specialist delegation.
- The actual Codex collaboration policy may restrict spawning unless a user explicitly requests delegation. Such a host policy is an observed adapter constraint and must be recorded, not worked around.
- The documentation does not establish Windows support, exact client behavior, persistence, or security isolation for this specific installation.
