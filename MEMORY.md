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
- `H0-05` is complete: Lucas selected OmniRoute as the required local gateway for all initial model calls. Synthetic, public, internal and confidential material may be sent only when necessary and through an explicitly allowlisted upstream route for that data class; secrets, credentials, authentication material and regulated data remain prohibited by default. No credentials, upstream route or gateway configuration has been added, and no provider integration is yet functional.
- `H0-08` is complete: the H0 baseline is frozen with a durable state/handoff record. The next ready item is `H1-01`, component architecture and dependency boundaries.
- `H1-01` is complete: the release-1 reference architecture is local-first ports/adapters in TypeScript on a supported Node.js LTS runtime. Canonical state stays repository-backed; executor, OmniRoute and all external capabilities are adapter boundaries. The next ready item is `H1-02`, versioned workspace/project/install schemas.
- `H1-02` is complete: JSON Schema Draft 2020-12 is the canonical contract format for v1. Workspace/build-state/managed-target/installation schemas have valid and invalid fixtures verified by a dependency-free Node check. A pinned full schema engine is required before untrusted runtime configuration is accepted. The next ready item is `H1-03`.
- `H1-03` is complete: v1 contracts now cover agents, stages, pipeline definitions/instances, delegations, runs, events, handoffs, evidence and provider status. The next ready item is `H1-04`, state machines and idempotent transitions.
- H1 is complete: state transitions, authority/approval enforcement, append-only/redacted event policy, TypeScript capability ports and schema/version compatibility are recorded and verified.
- H2-01 is complete: root source guidance explicitly enters `harness_build` and a Codex Desktop/native-Windows entrypoint routes sessions through persisted build state, the canonical plan, and documented adapter limits. The next ready item is `H2-02`, AI-first bootstrap and minimal project discovery.
- H2-02 is complete: the executor-neutral AI-first bootstrap protocol starts the agent before helpers. Bounded discovery only lists one root level or reads explicitly named, root-relative files with provenance; it is offline, read-only, and makes no architecture decision. The next ready item is `H2-03`, workspace/work-mode resolution and reconciliation.
- H2-03 is complete: the resolver combines prompt intent, top-level manifest identity, Git-root verification, and manifest timestamps. It returns `resolved`, `reconcile`, or `needs_human_input`; source-to-target conflicts cannot route implicitly. The next ready item is `H2-04`, contextual instruction and artifact loading.
- H2-04 is complete: initial build context now requires `AGENTS.md`, `MEMORY.md`, `LOG.md`, build state, the matching blueprint work item, and a handoff, all with local provenance. Later task context accepts only explicit approved-root references and never relies on a transcript. The next ready item is `H2-05`, the real executor adapter and capability report.
- H2-05 is complete: the Codex Desktop/native-Windows adapter has a host-bridge contract that requires a matching delegation ID and proof of a separate context before dispatch can succeed. Wait/cancel preserve explicit terminal outcomes. Its capability report remains honest when no bridge is attached (`host_bridge_unavailable`) and retains the H0-03 distinction between observed, partial, unproven, and untested capabilities. The next ready item is `H2-06`, role registry and delegation dispatch.
- H2-06 is complete: the bootstrap registry defines the Master as a coordinator and defines one bounded specialist per product pillar. Dispatch requests include explicit context, exact role write scope, expected outputs, capability boundary, and escalation path; role scope cannot be silently widened. The next ready item is `H2-07`, durable wait/result/error/timeout/cancel/retry lifecycle handling.
- H2-07 is complete: each delegation attempt now has an explicit lifecycle around dispatch, wait, timeout, cancellation, and adapter errors. Retry creates a new attempt linked through `retryOf` and leaves the prior terminal record intact. The exported records are in-process only; H3 will persist them as canonical run artifacts. The next ready item is `H2-08`, capability visibility for the Master and compatible specialists.
- H2-08 is complete: the capability matrix reports each required capability for the Master and all registered specialists independently. Missing role-specific host exposure is `unavailable`, never inherited. The current no-bridge baseline has 15 unavailable capabilities; no provider or tool has been falsely marked available. The next ready item is `H2-09`, Master synthesis and layered escalation.
- H2-09 is complete: Master synthesis preserves specialist reports/evidence and routes conflicts by layer (development → engineering → architecture → Lucas). Reserved authority actions route only to policy-authorized actors; the Master cannot add a specialist judgment or approve a reserved action. The next ready item is `H3-01`, durable state layout, atomic persistence, and artifact classification.
- H3-01 is complete: the implementation establishes a versioned project storage manifest, canonical/local/external/regenerable classification, root escape rejection, and validated sibling-temp atomic writes. External providers remain unconfigured. The next ready item is `H3-02`, canonical memory and artifact index.
- Module convention correction: TypeScript ESM modules added from this session use `.mts`; newly created H3-02 modules will follow `.mts`. Existing `.mjs` modules remain untouched unless a scoped migration is explicitly accepted.
- H3-02 is complete: canonical memory has owner-bound baseline, backlog, decisions, engineering, QA, and governance domains. Artifact references require stable IDs, project-root containment, domain/path matching, explicit provenance, and SHA-256 evidence. The next ready item is `H3-03`, run/event log, evidence index, checkpoint, and handoff.
- Persistence correction: an earlier session created the H3-02 implementation before fully closing all durable memory updates. This is recorded as a protocol violation, not as successful work. The corrected rule is inviolable: no work item is complete until `harness-build.yaml`, `MEMORY.md`, `LOG.md`, and the run/handoff are synchronized and committed.
- Checkpoint rule clarified by Lucas: update both repositories' `MEMORY.md`, `LOG.md`, and the blueprint `BLUEPRINT_STATUS.yaml` at every checkpoint, not only work-item completion. H3-03 is now active.
- H3-03 is complete: append-only JSONL events, strict event classification, SHA-256 evidence index, and atomic checkpoint/handoff artifacts have recovery readers. H2/H3 regressions and 22 contract fixtures passed; final evidence and checkpoint are persisted under `build/runs/build-20261121-h3-run-artifacts/`.
- H3-04 is complete: build-state recovery validates source identity, resumes only a matching active run, and selects the first plan-ordered work item whose dependencies are durably done. Duplicate keys, unknown dependencies, stale next pointers, and active-run mismatches fail closed. The source manifest's stale duplicate keys were normalized. Full regression passed; the next ready item is H3-05.
- Post-close recovery was verified against the actual source: the CLI selected `H3-05` with dependencies `H1-03` and `H2-06`; the result is in the H3-04 evidence index.
- H3-05 is complete: graph schema and registry-aware validator enforce stage/role contracts, dependencies, cycles, inputs/outputs, and deterministic topological order. Full H2/H3 regression passed and final evidence is persisted.
- H3-06 is complete: the proportional composer deterministically reuses a smallest eligible pipeline or composes a validated temporary graph, rejects undeclared external inputs, records rationale/provenance, and stores a hash-verified per-run snapshot. Full H1-H3/H2 regressions and 26 contract fixtures passed; evidence is in `build/runs/build-20261121-h3-pipeline-composer/`.
- H3-07 is active: implement auditable per-stage lifecycle state, gates, pause/resume, retry and exception routing, retaining lineage to the originating pipeline snapshot. Its run is `build/runs/build-20261121-h3-stage-lifecycle/`.
- H3-07 intermediate checkpoint: lifecycle state is snapshot-linked and content-hash verified; transitions are append-only and operation-ID idempotent; gates enforce dependencies, output hashes, and evidence. Pause/resume, bounded retries, needs-input/fail/cancel exhaustion routes, and required-output protection are implemented. All H1-H3/H2 regressions and 28 contract fixtures passed. Revision-review linkage remains to finish.
- Tooling limitation: the bootstrap host has no YAML parser installed; no dependency was added merely to validate the bootstrap artifacts.
