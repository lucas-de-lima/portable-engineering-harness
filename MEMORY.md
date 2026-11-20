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
- `H0-03` is complete: Codex Desktop on native Windows is `smoke_verified_with_gaps` after observed separate delegation, result return, controlled failure, interruption, and artifact-only resumption.
- Adapter gaps are explicit: no authoritative client-version/tool-inventory exposure, no proof of host-enforced filesystem isolation, and no nested-delegation or parallelism test.
- `H0-04` is complete: native Windows is the primary platform; Linux and WSL2 are explicitly unsupported pending their own probes.
- `H0-07` is complete: release 1 has one extensible reference adapter, Codex Desktop/native Windows.
- `H0-05` is prepared and needs Lucas's decision: direct provider/model policy, permitted data classification, and retention/fallback acceptance. No credentials or provider configuration were added.
- Tooling limitation: the bootstrap host has no YAML parser installed; no dependency was added merely to validate the bootstrap artifacts.
