# Codex Desktop / Windows entrypoint — `harness_build`

Use this entrypoint only in the Portable Engineering Harness source repository.
It starts a build session; it does not invoke the Harness against another
project.

## Session contract

1. Read the root `AGENTS.md` and `harness-build.yaml`.
2. Confirm `workspace_kind=harness_source`,
   `work_mode_default=harness_build`, and that the requested work is a Harness
   build or verification activity.
3. Recover the active or most recent run from `build/runs/`, then read the
   matching blueprint work item before selecting work.
4. If an active item can safely resume, continue it. Otherwise select only
   `next_ready_item`; do not skip the build plan.
5. Before a material write, create a run record with its work-item ID, purpose,
   expected outputs, acceptance criteria, and evidence locations.
6. On completion, persist result, evidence, limitations, handoff, and the next
   ready item. A failed or interrupted delegation stays explicit; it is never a
   success by omission.

## Codex adapter limits

- Native Windows is supported with documented gaps in `support-matrix.yaml`.
- Do not assume nested delegation, parallelism, host-enforced filesystem
  isolation, or per-agent tool inheritance; use only observed capability and
  record new probes.
- Delegate only when the task and host authorization permit it. Delegation must
  use distinct agent contexts and persisted artifact references.
- Treat tools, external content, and model/provider connectivity as unavailable
  until their adapter/provider evidence says otherwise.

If the prompt, filesystem evidence, and manifest disagree, stop and reconcile
the identity or ask the operator. Do not silently switch to `target_delivery`.
