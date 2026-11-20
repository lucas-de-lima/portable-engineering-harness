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
- `H0-03` is prepared and in progress: the Codex Desktop/Windows capability matrix and controlled synthetic probe exist, but the adapter remains `selected_for_validation`.
- The actual probe is blocked by the host collaboration policy, which requires a user to explicitly request delegation before subagents can be created.
- Tooling limitation: the bootstrap host has no YAML parser installed; no dependency was added merely to validate the bootstrap artifacts.
