# Build Memory — Portable Engineering Harness

## Canonical context

- `workspace_kind`: `harness_source`
- `work_mode_default`: `harness_build`
- Product status: `under_construction`
- Source blueprint: `M:\Projetos\portable-engineering-harness-blueprint-v1.0.0\engineering-harness-blueprint`
- Product owner: Lucas de Lima

## Initial decisions

- The executable source repository is `M:\Projetos\portable-engineering-harness`.
- Git is required and initialized.
- The initial executor candidate is Codex on native Windows; its genuine multi-agent behavior must be observed and recorded before it is declared supported.
- Initial source version is `0.1.0-dev`; redistribution is prohibited pending an explicit release-license decision.

## Current build state

- `H0-01` is complete: the separate source repository has its Git root, pre-release license, version, and explicit blueprint relationship.
- `H0-02` is complete: `harness-build.yaml` plus the first durable run/handoff record establish recoverable build state.
- `H0-06` is complete: `storage-policy.yaml` declares repository-backed canonical state, ignored local runtime/backup locations, recovery order, retention baseline, and secret exclusion.
- Next ready item: `H0-03` — validate real Codex delegation on native Windows before declaring adapter support.
- Tooling limitation: the bootstrap host has no YAML parser installed; no dependency was added merely to validate the bootstrap artifacts.
