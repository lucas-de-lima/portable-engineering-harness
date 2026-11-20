# Portable Engineering Harness — Source Repository Guidance

This repository is the source code of the Portable Engineering Harness. Until a release-readiness decision is recorded, work here builds or verifies the Harness; it does not develop a target system.

## Required start sequence

1. Read `harness-build.yaml`, `MEMORY.md`, `LOG.md`, and the active run handoff.
2. Read the referenced build-plan item and supporting blueprint artifacts in the canonical blueprint location recorded in `harness-build.yaml`.
3. Confirm `workspace_kind=harness_source` and select only the next unblocked work item.
4. Record a run before writing; update `MEMORY.md` and append an outcome to `LOG.md` at every completed checkpoint.

Never claim a provider or executor integration is functional without an observed, recorded smoke test. Preserve the production boundary: the Harness may prepare homologation evidence but never deploys to production.
