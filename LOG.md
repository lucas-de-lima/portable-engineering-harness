# Build Log — Portable Engineering Harness

## 2026-12-30 — v1.6.0: Orchestrator Hard-Lock, Packaged Release Bundle, Configurable Versioning & Test/QA Specialists

- Implemented `scripts/build-release-bundle.mjs` and updated `.github/workflows/release.yml` to build and publish `harness-bundle-vX.Y.Z.tar.gz` + `SHA256SUMS.txt` with all 42 commit-pinned, SHA-256-verified curated `SKILL.md` files, `NOTICE.md`, `providers.snapshot.json`, and `schemas/v2/`.
- Upgraded `harness-update.mjs` with atomic staging, SHA-256 release bundle verification, non-destructive `migrate-manifest.mjs` v2 migration, root `AGENTS.md` Orchestrator Hard-Lock refresh, valid `# HARNESS:START` `.gitignore` markers, and managed Git hooks installation.
- Implemented `harness-delegate.mjs` (1-command surface-filtered briefs, Leases, physical `read_only` & `test-specialist` write-scope checks, SHA-256 Subagent Receipts, and `.harness-local/metrics.jsonl` ROI telemetry), `verify-delivery-gate.mjs` v2 (eliminating historical `LOG.md` bleed and verifying SHA + Subagent Receipts), `verify-git-gate.mjs` v2 (configurable `versioning.mode` + fail-closed `work_mode`), `verify-onboarding-gate.mjs`, `harness-install-hooks.mjs`, `harness-doctor.mjs`, and `sync-ide-wrappers.mjs` v2 (Claude least-privilege subagents, modern Antigravity skills, Cursor `.mdc`).
- Activated `test-specialist` (independent TDD `Red`) and `qa-specialist` (independent AC/E2E QA) across `config/roles-catalog.v1.json`, `config/skills-registry.v1.json`, `CORE_PROTOCOL.md`, and modular `docs/bootstrap/protocols/*.md`.
- Sanitized machine-specific local paths and legacy `"Lucas"` / `"Master"` strings across `README.md`, `MEMORY.md`, `harness-build.yaml`, `config/providers.v1.json`, `config/roles-catalog.v1.json`, and `src/application/role-registry.mjs`.

## 2026-12-24 — v0.6.2: Story Delivery Hard-Gate

- Updated `AI_FIRST_BOOTSTRAP.md`, `ai-first-bootstrap.mjs`, and `VERSION` (`0.6.2`) with mandatory `development-specialist` delegation, automatic parallel Shift-Right (`review-specialist` + `security-specialist`, never optional/never ask), and required `.harness/LOG.md` proof (`dev_agent`, `review_gate`, `security_gate`) before reporting any `US-*` as complete.

## 2026-12-24 — v0.6.1: Presentable Repository Baseline

- Refined the `v0.6.0` Git Bootstrap Gate in `AI_FIRST_BOOTSTRAP.md`, `ai-first-bootstrap.mjs`, and `VERSION` (`0.6.1`) to require root `README.md`, GitHub `description`, 4–6 `topics`, and optional `v0.0.1-baseline` tag when creating a remote repository.

## 2026-12-24 — v0.6.0: Project Identity & Git Bootstrap Gate

- Updated `docs/bootstrap/AI_FIRST_BOOTSTRAP.md`, `src/application/ai-first-bootstrap.mjs`, and `VERSION` (`0.6.0`) with the Pass 0 provisional name check (up to 5 suggestions) and the Onboarding Exit Gate (official name/slug, `git init` + initial baseline commit, 3 GitHub remote options).

## 2026-12-24 — v0.5.0: Context Isolation & Delta Re-validation Gate

- Added `contextMode` (`continuity` | `fresh_adversarial`), `requiredContextRefs`, and `forbiddenContext` to `role-registry.mjs` and `roles-catalog.v1.json`.
- Updated `createDelegationRequest` (`isolateAuthorReasoning`, `decisionType`, `previousDecisionRef`, `operatorDelta`), `AI_FIRST_BOOTSTRAP.md`, `ai-first-bootstrap.mjs`, and `test-h2-06-role-registry.mjs`.
- Bumped `VERSION` to `0.5.0`.

## 2026-12-24 — v0.4.0: 6th Pillar (Cyber Security / `security-specialist`) & Supply Chain Governance

- Implemented Doc 26 (`26_CYBER_SECURITY_PILLAR_AND_EXECUTION_PLAN.md`) from the Blueprint into `portable-engineering-harness` `0.4.0`:
  - `src/application/role-registry.mjs`: added `product` and `security` pillars and `product-specialist` + `security-specialist` (`read_only`, `blocking_security_findings`) — 12 roles total.
  - `config/roles-catalog.v1.json`: added `security-specialist` with 11 curated security skills (progressive on-demand loading) and removed `agent-security-hardening` from `challenger-specialist`, `review-specialist`, and `engineering-specialist`.
  - `config/skills-registry.v1.json` & `config/skills-NOTICE.md`: added `trailofbits/skills` (commit `c8b882174a4a67ef0ff56ea9eb1f02fd62e764e5`, `CC-BY-SA-4.0`) and all 10 new security skill entries (`security-review`, `security-bounty-hunter`, `web-perimeter-owasp-2025-audit`, `cloud-infrastructure-security`, `production-audit`, `sharp-edges`, `insecure-defaults`, `supply-chain-risk-auditor`, `differential-review`, plus `agent-security-hardening` reassigned).
  - `docs/bootstrap/AI_FIRST_BOOTSTRAP.md` & `src/application/ai-first-bootstrap.mjs`: added Shift-Left `SECURITY-BASELINE.md` + `AC-SEC-*`, 3-Gate Supply Chain vetting, Security Retro-Trigger, and Shift-Right parallel `review-specialist` + `security-specialist` gate in the Daily Delivery Protocol.
  - `scripts/verify-phase-a.mjs`: enforces >= 12 canonical roles including `security-specialist` and `product-specialist` alongside physical `SKILL.md` checks.
  - Tests updated for 12 roles (`test-h2-06-role-registry.mjs`, `test-h2-08-capability-matrix.mjs`, `test-h4-pillars.mts`). All 27/27 regression scripts passed.
  - `VERSION` bumped to `0.4.0`.

## 2026-12-18 — Pilot onboarding safeguards, OTLP protobuf exporter, and schema-aligned target runner

- Promoted blueprint onboarding refinements into `docs/bootstrap/AI_FIRST_BOOTSTRAP.md`, `src/application/ai-first-bootstrap.mjs`, and `scripts/test-h2-02-bootstrap.mjs` (`.gitignore` coverage for `.harness/runs/`, portable manifest refs, canonical local `CONFIRMED` baselines, thin root `AGENTS.md`, and Daily Delivery Protocol).
- Added zero-dependency `src/adapters/local/otlp-proto-exporter.mjs` (`application/x-protobuf` with sensitive-key redaction, live-verified against Phoenix `http://127.0.0.1:6006/v1/traces` returning `HTTP 200`) and `src/adapters/local/target-runner.mjs` aligned with `schemas/v1/run-artifacts.schema.json`, covered by `scripts/test-target-runner-and-otlp.mjs`.

## 2026-11-21 — Ready-for-target-use decision 0.2.0

- Lucas explicitly selected `ready_for_target_use=true` for version 0.2.0.
- CodeGraph 1.6.4 and Graphify 0.9.115 retain live smoke evidence.
- OmniRoute remains loopback-healthy but not credential/model-smoke verified:
  dashboard login requires a local password and no upstream model call was
  executed. ai-memory, ECC, Matt Pocock, Anthropic publications and Harness2
  remain unconfigured or contract-only as recorded by the provider manifest.

## 2026-11-21 — H8-12 release-candidate decision

- Lucas selected `release_candidate` with version `0.2.0`.
- `ready_for_target_use` remains false; this decision does not convert
  contract-only or unconfigured providers into smoke-verified integrations.
- H9 and H10 do not exist in the master plan and were removed as a prompt-entry
  mistake.
- Next operation is evidence-backed native-Windows integration verification.
- Live native-Windows smoke: CodeGraph 1.6.4 indexed 2 TypeScript files (46 nodes, 134 edges); Graphify 0.9.115 extracted 2 files (44 nodes, 61 edges) and returned a query answer. OmniRoute loopback `/api/health` returned 200 but no upstream model call was attempted.

## 2026-11-21 — H8-01 through H8-11 integrated E2E validation completed

- Added an H8 synthetic validation module and test for H8-01 through H8-12
  contracts, including new-system, legacy, four-pillar, reopen, GMUD,
  pipeline audit, provider collaboration, Harness2 isolation, traceability,
  operations documentation and readiness reporting.
- Corrected a stale H2-08 capability-matrix assertion from five roles to the
  actual nine-role H4 catalog.
- All H2 through H8 test modules and H1 contract validators passed:
  34 schema fixtures, 8 state-transition invariants and 5 authority/event/
  compatibility invariants.
- H8-12 remains pending because Lucas has not granted an explicit
  `ready_for_target_use` release decision. External provider smoke evidence and
  Linux/WSL2 live probes remain unavailable.

## 2026-11-21 — H6-01 through H6-09 and H7-01 through H7-07 completed

- Added capability profiles, isolated writer scopes, untrusted-input handling,
  secret redaction, network/dependency trust, provider change previews,
  upgrade rollback, retention and release inventory.
- Added native-Windows/WSL/Linux portability profiles, clean and customized
  install scenarios, N-1 migrations, graph metrics, recovery and fixture
  performance baselines.
- Linux and WSL2 remain unsupported without live host probes. WSL2 caches,
  indexes and daemons stay separate.
- `scripts/test-h6-h7.mts` and build recovery passed. Next item: H8-01.

## 2026-11-21 — H5-01 through H5-18 completed

- Added an opt-in provider manifest and H5 integration contracts for CodeGraph, Graphify, ai-memory, ECC, Matt Pocock, Anthropic publications, Spec Kit, Harness2, OpenTelemetry, Phoenix and OmniRoute.
- Implemented honest provider states, platform caveats, canonical handoffs, on-demand skills, publication provenance, Spec Kit artifact mapping, isolated Harness2 evaluation proposals, local trace fallback, federated context assembly and per-role capability matrix.
- External integrations are `contract_only` or `unconfigured`; no live installation or smoke success is fabricated.
- `scripts/test-h5-integrations.mts` and JSON manifest parsing passed. Next required item is `H6-01`.

## 2026-11-21 — H4-01 through H4-10 completed

- Expanded the specialist registry to nine roles across Master and the architecture, engineering, backlog, development, test, QA, review, and release-readiness functions.
- Implemented the H4 pillar workflow as synthetic, evidence-backed artifacts: proportional architecture pipeline and baseline approval, legacy analysis-only baseline, engineering compatibility escalation, architecture reopening, backlog hierarchy, TDD unit lifecycle, independent QA/review, homologation and conditional GMUD gates, and Lucas-owned next-scope selection.
- Architecture and reopening authority remain with Lucas; homologation and GMUD remain with external approvers; production deployment stays forbidden.
- `scripts/test-h4-pillars.mts` and the registry test passed. Next required item is `H5-01`.

## 2026-11-21 — H3-10 completed

- Implemented explicit promotion of temporary pipelines to project/upstream targets.
- Added an immutable proposal contract and local persistence with source snapshot provenance, generalization fields, review evidence hashes, stable promotion identity, and Lucas-only promotion authority.
- Promotion can remain `review_required`, become `promoted`, or become `rejected`; automatic promotion is prohibited and terminal state cannot regress.
- The focused H3-10 test passed. Repeated persistence is idempotent and changed/missing review evidence fails read.
- Next required work item is `H4-01`, the initial specialist catalog and role contracts.

## 2026-11-19 — H0-01 completed

- Created the separate executable source repository at `M:\Projetos\portable-engineering-harness`.
- Initialized Git.
- Recorded the source identity, initial build context, version, and restricted pre-release licensing state.
- Linked the repository to the canonical blueprint path.
- Verified Git initialization and root artifacts. H0-01 is complete.

## 2026-11-19 — H0-02 completed

- Added `harness-build.yaml` with the source identity, release/build state, active run, work-item statuses, evidence, and next ready work.
- Added durable `run.yaml` and `handoff.md` for `build-20261119-h0-bootstrap`.
- The selected initial executor candidate is Codex Desktop on native Windows; it remains unverified until H0-03 observes real delegated work.
- Verified required state fields and Git whitespace. A YAML semantic-parser check could not run because the local Python environment has no YAML module; no unplanned dependency was installed.
- Next ready item: run the H0-03 executor capability probe with actual specialist delegation.

## 2026-11-19 — H0-06 completed

- Added the source-repository storage policy and Git-ignore rules.
- Canonical build state, run records, evidence and handoffs remain versioned in this repository; caches, sessions, temporary outputs, backups and secrets are local-only.
- Defined recovery order and atomic-write/backup baseline without configuring any external provider.
- Verified that no external memory, trace, or model service is represented as functional.
- Next required item remains `H0-03`: observe genuine Codex specialist delegation on native Windows.

## 2026-11-19 — H0-03 probe prepared

- Consulted current official OpenAI multi-agent documentation and recorded its source and beta status.
- Added a capability matrix and controlled synthetic test contract for Codex Desktop on native Windows.
- Created the durable H0-03 run and handoff records. No adapter capability is claimed supported from documentation alone.
- Execution is waiting for explicit user authorization to create actual delegated agents in this host; policy cannot be bypassed and persona switching is prohibited.

## 2026-11-19 — H0-03 completed

- Executed a synthetic probe after Lucas explicitly authorized delegated agents.
- Observed two distinct read-only specialists, result collection, a preserved controlled command failure (`exit 1`), and a coordinator-driven interruption.
- A fresh coordinator reconstructed the persisted outcomes from run artifacts only.
- Codex Desktop/native Windows is `smoke_verified_with_gaps`; unproven capabilities remain explicitly recorded rather than implied.
- Next ready item: `H0-04`, support matrix for Windows, Linux, and WSL2.

## 2026-11-19 — H0-04 and H0-07 completed

- Declared native Windows as the primary platform based on the observed Codex probe and kept its capability gaps visible.
- Marked Linux and WSL2 unsupported, rather than assumed portable, until each has an equivalent host probe. WSL2 index/cache sharing is prohibited pending provider evidence.
- Limited release 1 to one reference adapter, Codex Desktop/native Windows, while preserving an explicit adapter extension path.
- Next ready item: `H0-05`, direct model/provider and data policy.

## 2026-11-19 — H0-05 prepared pending provider decision

- Added a provider/data-policy ADR and durable run/handoff record.
- Confirmed that no direct provider, gateway, endpoint, model identifier, or credential is configured or claimed functional.
- Interim behavior is safe and explicit: no direct provider calls; provider-dependent capabilities remain unconfigured.
- Completion requires Lucas to choose the provider/model policy and allowed data classification.

## 2026-11-20 — H0-05 completed: OmniRoute gateway and data policy

- Lucas selected OmniRoute as the required gateway for all initial Harness model calls; direct provider calls are not an initial-release path.
- The gateway must run locally on loopback until a separate deployment decision changes that topology.
- Synthetic, public, internal and confidential material may be provided only when necessary, context-minimized and routed to an exact locally allowlisted upstream provider/model that permits the request's classification.
- Secrets, credentials, authentication material and regulated data remain prohibited by default. Route fallback fails closed when no eligible allowlisted route exists.
- No gateway, credential, endpoint or upstream provider/model has been configured; the integration is not claimed functional. A synthetic/public gateway smoke test remains required after a pinned, secret-backed local installation.

## 2026-11-20 — H0-08 completed: initial build state frozen

- Recorded the completed H0 baseline and its evidence in the source manifest and a durable run/handoff pair.
- Preserved the distinction between an accepted gateway policy and an unconfigured, unproven provider integration.
- Next ready item: `H1-01`, component architecture, process boundaries, configuration layout and dependency directions.

## 2026-11-20 — H1-01 completed: reference architecture

- Accepted a local-first TypeScript/Node.js ports-and-adapters architecture for the initial executable Harness.
- Separated pure contracts and policy, application use cases, external adapters and host-specific composition/configuration.
- Kept repository artifacts canonical and the selected executor/OmniRoute gateway outside the core behind explicit ports.
- No provider, gateway, runtime dependency or target-project integration was installed. Next ready item: `H1-02`, schema and installation contracts.

## 2026-11-20 — H1-02 completed: identity and installation schemas

- Added versioned JSON Schema contracts for workspace identity, source build state, managed-target project manifests and installation records.
- Added valid and deliberately invalid fixtures plus a dependency-free Node validator; all eight fixture cases and all JSON schema parses passed.
- Documented migration/error policy and deferred the pinned full JSON-Schema engine to the executable dependency scaffold.
- Next ready item: `H1-03`, agent/pipeline/run/event/evidence/provider contracts.

## 2026-11-20 — H1-03 completed: execution contracts

- Added the versioned execution-contract schema and contract map for agents, pipelines, runs, delegations, events, handoffs, evidence and providers.
- Added valid and invalid execution fixtures; validation rejects an invalid provider status and invalid delegation attempt/status.
- Next ready item: `H1-04`, project/run state machines and idempotency.

## 2026-11-20 — H1 completed: enforceable core contracts

- Added testable lifecycle state transitions, including idempotency and explicit blocks against skipping architecture, GMUD or production boundaries.
- Added authority, event/redaction and compatibility policies; policy checks passed.
- Added dependency-free TypeScript contracts for all required executor/provider/capability ports.
- Next ready item: `H2-01`, executable Harness source entrypoints and bootstrapping.

## 2026-11-20 — H2-01 completed: source and Codex build entrypoints

- Reworked the source-root `AGENTS.md` into a concise, explicit `harness_build` entrypoint that routes agents to build state, durable run recovery, and the canonical blueprint plan.
- Added the Codex Desktop/native-Windows entrypoint at `docs/executors/codex-desktop-windows/ENTRYPOINT.md`; it preserves known adapter constraints instead of assuming tool inheritance, parallelism, isolation, or nested delegation.
- Recorded run evidence and handoff under `build/runs/build-20261120-h2-entrypoints/`.
- No provider, model, target-system instance, or new executor integration was configured. Next ready item: `H2-02`.

## 2026-11-20 — H2-02 completed: AI-first bootstrap and bounded discovery

- Added an executor-neutral bootstrap protocol that makes the agent, not an installer or scanner, responsible for progressive discovery, evidence interpretation, approvals, and reporting.
- Added a read-only, offline helper with two bounded operations: one-level orientation and explicitly requested file inspection. It preserves `OBSERVED`/`UNKNOWN` state and direct file hashes while refusing traversal outside the selected root.
- Added a synthetic project fixture and automated checks for non-recursion, explicit paths, missing files, traversal rejection, metadata provenance, and a stable Harness reference when the CLI is called from a target project.
- No target project was modified and no graph, memory, model, or provider integration is claimed. Next ready item: `H2-03`.

## 2026-11-20 — H2-03 completed: workspace and work-mode resolution

- Added a read-only resolver that combines operator intent, parsed manifest identity, Git-root verification, and observed timestamps.
- Conflicts across Harness-source and managed-target modes return `needs_human_input`; absent, unverified, or time-inconsistent evidence returns `reconcile` rather than selecting a mode silently.
- Exposed resolution via `bootstrap-cli.mjs resolve`, with tests for agreement, boundary conflict, absent Git root, missing manifest, invalid timestamp, and the local YAML identity subset.
- The YAML subset is deliberately limited to top-level identity values; it is not represented as full configuration validation. Next ready item: `H2-04`.

## 2026-11-20 — H2-04 completed: contextual instruction and artifact loading

- Added a durable first-run loader that reads `AGENTS.md`, `MEMORY.md`, `LOG.md`, build state, the precise blueprint work item, and a handoff before work selection.
- The loader rejects a request that differs from persisted `next_ready_item`; every returned artifact records path, byte count, modification time, and SHA-256.
- Later task reads require explicit source-root-relative paths and reject traversal, missing, non-file, or oversized artifacts. Conversation transcripts and auxiliary providers are not recovery fallbacks.
- Unit checks, H2-03 regression, and a real source/blueprint loader invocation passed. Next ready item: `H2-05`.

## 2026-11-20 — H2-05 completed: Codex executor adapter and capability report

- Added a Codex Desktop/native-Windows executor adapter with an explicit host-bridge boundary. Dispatch includes the delegation identity, role, objective, context references, write scope, attempt, and a required separate context.
- The adapter accepts dispatch, wait, and cancellation only when the bridge returns matching delegation identity and explicit outcomes. With no bridge it returns `unavailable`; it never claims a simulated local call is a live delegated agent.
- Added a machine-readable capability-report command and documentation that distinguish H0-03 observations from partial, unproven, and untested capabilities.
- Verified H2-05 plus H2-03/H2-04 regressions and whitespace. Next ready item: `H2-06`, the role registry and delegation dispatch.

## 2026-11-20 — H2-06 completed: role registry and bounded delegation dispatch

- Added the release-1 bootstrap role registry: a management-only Master plus one bounded specialist for each architecture, engineering, backlog, and development pillar.
- A delegation now requires a registered specialist, objective, non-empty explicit context references, attempt, the exact write scope, output contract, capability boundary, and escalation policy. The Master cannot dispatch itself as a specialist or widen the specialist's write scope.
- Extended the Codex host envelope with the output/capability/escalation contract; unavailable host access remains `not_dispatched`.
- Verified the H2-06 unit suite, H2 regressions, schema fixtures, and whitespace. Next ready item: `H2-07`.

## 2026-11-21 — H2-07 completed: explicit delegation lifecycle and retries

- Added an in-process lifecycle coordinator for registered delegation attempts. Dispatch, wait, timeout, cancel, and executor-adapter failures all resolve to explicit terminal states with structured reasons.
- A retry is only allowed from `failed`, `timed_out`, `cancelled`, or `rejected`; it receives a new delegation ID, increments the attempt, links to the prior attempt, and cannot overwrite the original record.
- Verified the new lifecycle suite plus H2-02 through H2-06 regressions, schema/policy checks, and `git diff --check`.
- This is not yet durable canonical persistence: H3 will write attempt records and append-only events to run artifacts. Next ready item: `H2-08`.

## 2026-11-21 — H2-08 completed: explicit role capability matrix

- Added a role-by-role capability matrix for the Master and all registered specialists. A tool or provider is usable only when that exact role has an explicit `available` record with evidence.
- The matrix distinguishes `available`, `unavailable`, `denied`, `stale`, and `unverified`; it does not assume tool inheritance between agents. The current no-host-bridge baseline truthfully reports all 15 declared capabilities as unavailable.
- Added an `executor-cli.mjs capability-matrix` command, unit coverage, and architecture documentation. Verified H2 regressions, schema/policy checks, and whitespace. Next ready item: `H2-09`.

## 2026-11-21 — H2-09 completed: Master synthesis and layered escalation

- Added a deterministic Master coordinator that retains the originating specialist role, terminal state, and evidence references without producing specialist conclusions.
- Technical conflicts route development → engineering → architecture → Lucas; scope ambiguity routes to backlog. Authority actions are routed strictly from the policy, and the Master is denied when it tries to perform a reserved action.
- Verified the new unit suite with all H2 regressions, schema/state/policy checks, and whitespace. Next ready item: `H3-01`.

## 2026-11-21 — H3-01 started: durable project storage layout

- Began implementation of a versioned storage manifest, artifact classification, canonical layout creation, and validated atomic persistence.
- External memory, trace and model-provider state remains unconfigured; no provider integration is claimed.

## 2026-11-21 — H3-01 completed: durable project storage layout

- Added a versioned storage-layout schema and valid/invalid fixture coverage.
- Added project-layout creation, artifact classification, root escape protection, canonical artifact reads, and validated atomic sibling-temp writes.
- Verified the H3-01 unit suite, H2-02 through H2-09 regressions, H1 schema/state/policy validation, and whitespace.
- External providers remain unconfigured. Cross-process locking remains outside this item. Next ready item: `H3-02`.

## 2026-11-21 — MTS correction

- Corrected the `.mts` module convention for files introduced by this session:
  `master-synthesis.mts`, `project-storage.mts`, and their direct test modules.
- Updated imports and durable run/build references; `.mjs` remains present only
  in modules that predated this correction and is not used for newly added work.

## 2026-11-21 — H3-02 completed: canonical memory and artifact index

- Added the canonical memory-index schema, valid/invalid fixtures, `.mts` adapter, unit test, and architecture documentation.
- The index defines six owner-bound domains and rejects duplicate references, missing files, outside-root paths, and domain/path mismatches.
- External episodic-memory providers remain unconfigured. Next ready item: `H3-03`.

## 2026-11-21 — Memory-persistence protocol correction

- Recorded and corrected the failure to synchronize all canonical persistence
  surfaces before closing `H3-02`.
- `AGENTS.md` now declares memory persistence inviolable: `harness-build.yaml`,
  `MEMORY.md`, `LOG.md`, and the run/handoff must be updated and committed
  together.
- Future agents must verify Git state and evidence at the turn boundary rather
  than relying on a conversational checkpoint.

## 2026-11-21 — H3-03 checkpoint started

- Active work: run/event log, evidence index, checkpoint and handoff persistence.
- Lucas clarified that `BLUEPRINT_STATUS.yaml`, `MEMORY.md`, and `LOG.md` are
  required at every checkpoint. The source and blueprint repositories will be
  synchronized at start, intermediate checkpoints and close.

## 2026-11-21 — H3-03 intermediate checkpoint

- Implemented strict append-only events, SHA-256 evidence index, and atomic
  checkpoint/handoff JSON persistence with recovery readers.
- Initial H3-03 unit tests, MTS syntax check, and 18 contract fixtures passed.
- Persisted intermediate event, evidence index, checkpoint, and verification
  report. Full regression and final close remain.

## 2026-11-21 — H3-03 completed; H3-04 started

- H3-03 final regression passed: H3-01 through H3-03 suites, H2-02 through
  H2-09 regressions, 22 schema-contract fixtures, 8 state-transition checks,
  5 authority/event/compatibility checks, MTS syntax, and whitespace.
- Persisted final validation report, evidence index, completion event,
  checkpoint, and handoff. Cross-process event locking and external providers
  remain explicit limitations.
- Started H3-04 to recover build state and select the next ready item from
  canonical state and plan dependencies.

## 2026-11-21 — H3-04 intermediate recovery checkpoint

- Recovery found duplicate top-level state keys left in `harness-build.yaml` by
  prior edits. The manifest is normalized to one authoritative set of active,
  next-item, and update fields.
- The recovery parser rejects duplicate fields and run/work-item mismatches,
  parses the plan's dependency column, resumes only a matching in-progress run,
  and fails closed on unknown dependencies or contradictory next-item state.
- The live CLI now reconstructs the active H3-04 run from repository artifacts.

## 2026-11-21 — H3-04 completed; H3-05 ready

- Implemented the fail-closed build-state/plan parser, active-run resumption,
  dependency range expansion, and ready-item selection CLI.
- Normalized duplicate top-level active/next keys discovered in build state.
- H3-01 through H3-04 tests, H2-02 through H2-09 regressions, 22 contract
  fixtures, 8 state checks, 5 policy checks, actual recovery CLI and whitespace
  verification passed. Final event, evidence index, checkpoint and handoff are
  persisted. Next: `H3-05`.

## 2026-11-21 — H3-05 checkpoint started

- H3-04's actual post-close recovery CLI selected H3-05 from the canonical
  plan; the command result was added to H3-04's event/evidence artifacts.
- Began H3-05: pipeline graph schema and dependency/input/output/role validator.

## 2026-11-21 — H3-05 intermediate checkpoint

- Added the graph schema, structural validator, and valid/invalid fixtures.
- Validation checks duplicate IDs, unknown/missing dependencies, cycles,
  registered roles/pillars, required outputs, unprovided inputs, missing
  producer dependencies, and stable topological order.
- H3-05 tests, 24 contract fixtures, syntax and whitespace checks passed.
  Persisted the intermediate evidence index and checkpoint; full regressions
  remain pending.

## 2026-11-21 — H3-05 completed; H3-06 started

- H3-05 passed H3-01 through H3-05 suites, H2 regressions, 24 schema
  fixtures, state/policy checks, recovery CLI, MTS syntax and whitespace.
- Persisted final validation, event, evidence index, checkpoint and handoff.
- Started H3-06 for proportional pipeline composition with explicit rationale,
  provenance, H3-05 validation and an immutable snapshot reference.

## 2026-11-21 — H3-06 completed; H3-07 started

- H3-06 adds a proportional pipeline composer, versioned composition contract,
  deterministic reuse tie-break, explicit rejection of undeclared external
  inputs, and canonical per-run snapshots verified by SHA-256 on recovery.
- Full H1-H3/H2 regressions passed, including 26 schema-contract fixtures,
  8 transition invariants, 5 authority/event/compatibility invariants, syntax
  checks, and `git diff --check`. Evidence is indexed in the H3-06 run.
- H3-07 is active for per-stage execution state, gates, pause/resume, retries,
  and exception routing, with auditable lineage to the exact pipeline snapshot.
- Source `harness-build.yaml` and blueprint `BLUEPRINT_STATUS.yaml`, `MEMORY.md`,
  and `LOG.md` now agree on H3-07.

## 2026-11-21 — H3-07 intermediate lifecycle checkpoint

- Implemented the pipeline-instance schema, stage/run state machine, output and
  evidence gates, durable hash-verified state, and append-only transition log.
- Pause/resume preserves an active attempt; retries are bounded, require new
  evidence, and exhaustion routes to `needs_input`, `failed`, or `cancelled`.
- H3-01–H3-07/H2 regressions and 28 contract fixtures passed; evidence is
  indexed in the H3-07 run.
- Still active: add a review-linked proposal path for pipeline-definition
  changes; no definition mutation is currently exposed.

## 2026-11-21 — H3-07 completed; H3-08 started

- H3-07 added immutable pipeline-definition revision proposals linked to both
  the original and proposed snapshots. Persist/read verifies proposal,
  snapshot, and review-evidence hashes; proposals remain `review_required`.
- Full H2/H3 regressions passed, with 30 schema-contract fixtures, 8
  transition invariants, 5 authority/event/compatibility invariants,
  JavaScript syntax checks, and whitespace validation. Final evidence is
  indexed under `build/runs/build-20261121-h3-stage-lifecycle/`.
- H3-08 is active for grouped human-review questions, evidence-backed
  escalation, and H1-05 authority validation. Silence, timeout, or missing
  evidence must never become approval. The H3-08 start checkpoint is
  `build/runs/build-20261121-h3-human-review/`.

## 2026-11-21 — H3-08 completed; H3-09 started

- H3-08 added policy-pinned grouped human reviews, actor/action checks,
  append-only decisions, evidence-backed escalation, bounded deadlines, and
  explicit timeouts. Silence and late responses cannot approve; production
  deployment is denied.
- Full H2/H3 regressions passed with 32 schema-contract fixtures, 8
  transition invariants, 5 authority/event/compatibility invariants, JavaScript
  syntax, and whitespace checks. Final evidence is in the H3-08 run.
- No live notification or human identity provider is configured. Actor IDs are
  checked against policy but are not authenticated identities; trusted host
  attestation remains required for real approvals.
- H3-09 is active for idempotent installation/reconciliation through the
  AI-first workflow. Source `harness-build.yaml` and blueprint status/memory/log
  now agree on H3-09.

## 2026-11-21 — H3-09 completed; H3-10 next

- Implemented pure, evidence-based installation reconciliation and a local
  adapter that hashes explicitly named project files and re-verifies them on
  read. Decisions are immutable and keyed by run/request ID; retries return
  the same result, while changed input under a reused request ID is rejected.
- Appended one `installation.reconciled` event per decision. Bad toggles,
  timestamp conflicts, changed evidence, and invalid paths fail closed.
- The adapter reads the canonical top-level YAML manifest subset using the
  existing parser, rejects duplicate keys, and also accepts JSON manifests.
- No installer, managed-target write, external service, or human identity
  attestation is performed by this adapter.
- All 17 H2/H3 regression scripts passed with 34 schema-contract fixtures,
  8 transition invariants, 5 authority/event/compatibility invariants,
  JavaScript syntax, schema JSON, and whitespace checks. Evidence is indexed
  in `build/runs/build-20261121-h3-install-reconciliation/`.
- H3-10, explicit promotion of a temporary pipeline to a project/upstream, is
  the next required item.
