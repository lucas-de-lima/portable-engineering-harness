# Portable Engineering Harness — `harness_build`

You are building the Portable Engineering Harness itself. This is a
`workspace_kind=harness_source` repository and the default work mode is
`harness_build`; it is not a managed target system.

## Start here

1. Read this `AGENTS.md`, then `MEMORY.md` and `LOG.md`; these are mandatory
   durable entrypoints, not optional background material.
2. Read `harness-build.yaml` to recover identity, active work, and the next ready item, then the latest relevant `build/runs/*/handoff.md`.
3. Read the matching item in the blueprint build plan identified by
   `harness-build.yaml` before changing code or state.
4. Create a durable run record before writing. At completion, update the build
   state, `MEMORY.md`, `LOG.md`, and the run handoff with evidence and the next
   ready item.

## Inviolable memory persistence rule

- A work item is not complete until `harness-build.yaml`, `MEMORY.md`, `LOG.md`,
  and the matching run/handoff are all updated and committed together.
- At every checkpoint, including start, interruption, or phase transition,
  update `BLUEPRINT_STATUS.yaml` and the blueprint package's `MEMORY.md` and
  `LOG.md` as well as the source repository's matching state and memory files.
- The source and blueprint status must agree on the active item, completed
  work, and next required item. Recompute and verify the blueprint package
  manifest whenever files in that package change.
- Updating code or an `.mts` module without updating canonical memory and log
  is a protocol violation. Do not close or report the work item while these
  updates are missing.
- At every turn boundary, verify that the durable entries match the actual Git
  state and evidence. A conversational statement is never a substitute for
  repository-backed memory.

## Boundaries

- Build or verify the Harness only; do not create a `.harness/` managed-target
  instance here or invent target-system work.
- Use real delegated specialists when delegation is required. Never replace them
  with same-context persona switching.
- Do not claim a provider or executor capability without observed, durable smoke
  evidence. Unconfigured integrations remain unconfigured.
- Preserve the production boundary: the Harness can prepare homologation
  evidence but never deploys to production.

## Source file convention

- New executable TypeScript/JavaScript modules use `.mts`.
- New Node test modules use `.mts`.
- Do not introduce new `.mjs` modules; existing `.mjs` files require a separate
  migration decision rather than silent bulk conversion.

For Codex Desktop on native Windows, also read
`docs/executors/codex-desktop-windows/ENTRYPOINT.md`.
