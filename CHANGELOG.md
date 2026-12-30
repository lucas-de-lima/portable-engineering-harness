# Changelog — Portable Engineering Harness

All notable changes to this project will be documented in this file.
The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and [Semantic Versioning](https://semver.org/).

## [1.6.0] — 2026-12-30

### Added
- **Packaged Self-Contained Release Bundle (`scripts/build-release-bundle.mjs` + `.github/workflows/release.yml`):** Fetches all 6 upstream skill repositories at exact 40-char `pinned_commit` SHAs, runs static anti-prompt-injection safety checks (`scanSkillSafety`), verifies normalized-LF `expected_sha256` digests for all 42 curated `SKILL.md` files, bundles `.harness/skills/NOTICE.md` + `providers.snapshot.json` + `schemas/v2/`, and publishes `harness-bundle-vX.Y.Z.tar.gz` + `SHA256SUMS.txt` on GitHub Releases.
- **Orchestrator Hard-Lock Package (`harness-delegate.mjs`, `harness-install-hooks.mjs`, `verify-onboarding-gate.mjs`, `harness-doctor.mjs`):**
  - Pinned Orchestrator Kernel inside root `AGENTS.md` (survives `/compact` compaction) with Turn-0 Intent Triage Matrix covering 100% of operator prompts.
  - 1-command deterministic delegation packager (`harness-delegate.mjs prepare` / `complete` / `status`) with surface/phase skill filtering (`activation` metadata in `roles-catalog.v1.json`), physical `read_only` & `test-specialist` scope enforcement, SHA-256-sealed Subagent Receipts (`.harness-local/receipts/`), and `.harness-local/metrics.jsonl` ROI telemetry.
  - Managed Git `pre-commit` / `pre-push` hooks (`harness-install-hooks.mjs`), Phase-B exit verifier (`verify-onboarding-gate.mjs`), and 1-second unified diagnostic (`harness-doctor.mjs`).
  - Native least-privilege subagent/skill generation (`sync-ide-wrappers.mjs` v2): Claude `.claude/agents/<role>.md` stripping `Edit`/`Write` from `read_only` roles, modern Antigravity `.agents/skills/harness-*/SKILL.md`, and Cursor `.cursor/rules/harness-orchestrator.mdc`.
- **Configurable `versioning.mode` & Manifest v2 Migration (`verify-git-gate.mjs`, `migrate-manifest.mjs`, `schemas/v2/project-manifest.schema.json`):** Supports `feature_pr` (default agile), `homolog_stage`, `enterprise_gmud_cherrypick`, and `single_branch_snapshot`, plus fail-closed `work_mode` normalization (`ready` / `target_delivery` -> `delivery`).
- **Formal Activation of `test-specialist` & `qa-specialist` + Modular Phase Protocols (`docs/bootstrap/protocols/*.md`):** Independent TDD `Red` test authoring by `test-specialist` before `development-specialist` (`Green`) on `T1`/`T2`, and independent AC-traceability / E2E adversarial verification by `qa-specialist` during Shift-Right and Epic/MVP close.

### Fixed
- **Atomic `harness-update.mjs --apply`:** Downloads and SHA-256-verifies `harness-bundle-vX.Y.Z.tar.gz` from GitHub Releases and stages `.harness/upstream/` + `.harness/skills/curated/` atomically before modifying the live target.
- **`verify-delivery-gate.mjs` v2:** Eliminated historical `.harness/LOG.md` concatenation bleed across stories, enabled `--strict-sha` by default in Git repos, added cryptographic Subagent Receipt verification and manifest anti-tampering (`GATE_TAMPERING_DETECTED`), and fixed `.gitignore` markers to valid `# HARNESS:START` syntax.
- **Public Repository Hygiene:** Removed machine-specific host paths from `README.md`, `MEMORY.md`, `harness-build.yaml`, and `config/providers.v1.json`, and removed remaining hardcoded `"Lucas"` / `"Master"` strings from `config/roles-catalog.v1.json` and `src/application/role-registry.mjs`.

## [1.0.0] — 2026-12-24

### Added
- **Git Branching & GMUD Release Governance (`verify-git-gate.mjs`):** Blocks direct commits/pushes to `main`/`master` during `work_mode: delivery`; enforces `feat/us-XX-*` from `main` → `homolog` → operator-approved `gmud/<id>-<slug>` via `cherry-pick`.
- **Story Delivery Hard-Gate Verifier (`verify-delivery-gate.mjs`) & Shift-Right Severity Remediation:** Enforces branch, runner evidence, and Shift-Right proof (`dev_agent`, `review_gate`, `security_gate`), with `MEDIUM` fix-before-close and `LOW` tracked in `.harness/TECH-DEBT.md` (`low_debt_cap: 10`).
- **Upgradable `.harness/upstream/` Architecture, Self-Update & Uninstall (`CORE_PROTOCOL.md`, `harness-update.mjs`, `harness-uninstall.mjs`):** Physical separation of immutable `.harness/upstream/` from project-owned files (`PROJECT_OVERRIDES.md`, `project-manifest.yaml`, `runner.mjs`, baselines), `.harness/upstream-lock.json` 3-way SHA-256 drift detection with automatic backups, and clean uninstall stripping only `<!-- HARNESS:START/END -->` blocks.
- **Harness-Level Security:** Pre-LLM secret redaction (`redactSecrets`) in `target-runner.mjs` and Workspace Trust Gate (`verify-workspace-trust.mjs`).
- **Agnostic Commands & IDE Wrapper Generator (`docs/commands/*.md`, `sync-ide-wrappers.mjs`):** Canonical English recipes (`status`, `backlog`, `update`, `security-audit`, `gmud`, `dev-join`) + thin IDE wrapper generator.
- **Complexity Tiers (`T0`/`T1`/`T2`), Circuit-Breakers & Prompt-0 Language Detection:** Formalized in `CORE_PROTOCOL.md` and `AI_FIRST_BOOTSTRAP.md`.

## [0.3.0] — 2026-12-23

### Added
- **5th Pillar — Produto (`product-specialist`):** Added `product-specialist` to `config/roles-catalog.v1.json` covering the full product lifecycle (begin → middle → end) with on-demand skills from `anthropics/knowledge-work-plugins` (Product Management) alongside `grill-me` (`mattpocock/skills`).
- **Pass 0 — Product Discovery (`docs/bootstrap/AI_FIRST_BOOTSTRAP.md`):** Added greenfield/empty-directory entry point inside AI-First Onboarding with:
  - natural existing-docs check before Pass 0;
  - mandatory real subagent delegation to `product-specialist`;
  - 3 input tiers (*mini-briefing*, *medium briefing*, *raw dump*);
  - end-of-pillar `challenger-specialist` review (anti-goals, MVP vs. future);
  - `PRODUCT-BRIEF.md` as exit criterion.
- **Versioning hygiene:** Added `CHANGELOG.md` and synchronized `VERSION`, `harness-build.yaml`, and Blueprint `BLUEPRINT_STATUS.yaml` to `0.3.0`.

### Changed
- **Renamed `master` → `orchestrator`:** Updated `config/roles-catalog.v1.json` and `docs/bootstrap/AI_FIRST_BOOTSTRAP.md` to match the Blueprint rename (`Master` → `Orchestrator`).
- **Renumbered AI-First Onboarding:** Shifted previous onboarding steps after introducing Pass 0 Product Discovery.
- **Abstracted target authority:** Target-project escalation refers to the product owner / operator rather than a hardcoded personal name.

## [0.2.0] — 2026-11-21

### Added
- Completed H1–H8 build milestones, specialist pillars, provider integration contracts, security/portability policies, and `ready_for_target_use` decision.
- Subsequent pilot refinements (2026-12-17 / 2026-12-18): live OmniRoute & Phoenix `otlp-http-proto` verification, reusable `target-runner.mjs`, two-phase installation vs. onboarding boundary, root `AGENTS.md` + Daily Delivery Protocol, and mandatory curated `SKILL.md` loading.

## [0.1.0-dev] — 2026-11-19

### Added
- Initial `harness_source` repository bootstrap (`H0-01` through `H0-07`).

## [1.5.1] — 2026-12-26
- Enhanced Section 8 of `CORE_PROTOCOL.md` (Doc 31) with **chat-first intake**: operators can paste/attach images or `HTML` prototypes directly in chat, and the Orchestrator automatically organizes them into `.harness/design-refs/<screen-slug>.<ext>`.

## [1.5.0] — 2026-12-25
- Added Section 8 to `CORE_PROTOCOL.md` (Doc 31, **EXPERIMENTAL — pending extensive live validation**): **Design-to-Code Visual Parity Loop** accepting `.harness/design-refs/` images (`PNG`/`JPG`/`WebP`) and `HTML` prototypes, hybrid visual diff evidence + `review-specialist` 4-layer critique, `max_visual_rounds: 3` circuit-breaker, and automatic desktop → mobile derivation (unless deferred by operator).

## [1.4.0] — 2026-12-25
- Added mechanical Shift-Right **SHA / working-tree diff-hash lock** (`computeGitHeadSha`, `computeWorkingTreeDiffHash`, `--strict-sha`, `audited_head_sha`, `audited_diff_hash`) and `TECH-DEBT.md` `low_debt_cap` enforcement to `verify-delivery-gate.mjs`.
- Released alongside the zero-dependency unified **`scripts/harness-cli.mjs`** (`status`, `targets list/add`, `release`) in the Blueprint repository.

## [1.3.4] — 2026-12-25
- Tightened **Spec-Order Compliance & No Faked Prerequisites** in `CORE_PROTOCOL.md` §7: when triggered, the Orchestrator must explicitly list every missing prerequisite deliverable/route/screen and may not offer cosmetic UI/copy/E2E remediation as an alternative to building the missing prerequisite.

## [1.3.3] — 2026-12-25
- Added 4 generic, domain-agnostic quality gates in `CORE_PROTOCOL.md` §7: **E2E Suite Audit** (specialists audit actual `*.spec.*` coverage, not just `PASS`), **Zero Dead Controls**, **Spec-Order Compliance & No Faked Prerequisites** (forbids bypassing dependency-ordered stories to simulate unsatisfied prerequisites), and **User-Facing Copy Hygiene** (forbids leaking internal infra/schema tokens into end-user UI).

## [1.3.2] — 2026-12-25
- Added **Roundtable Accountability (*Mesa Redonda* — Anti-Passivity)** in `CORE_PROTOCOL.md` §2: Orchestrator is strictly a conduit, and every specialist has an explicit duty to challenge biased/narrow prompts, push back on peers with concrete evidence, and concede only to hard proof.
- Added **3 mandatory `blocked` triggers** in `CORE_PROTOCOL.md` §7: `US-*` missing from `BACKLOG.md`, card ACs missing from real codebase without `domain_only`/`partial` tag, and new `LOW`/`MEDIUM` findings not auto-logged into `.harness/TECH-DEBT.md`.
- Clarified **specialist-owned visual screenshot QA**: `review-specialist` / `challenger-specialist` must inspect desktop+mobile screenshots and emit an explicit visual findings list; sharing screenshot paths with the operator is optional.

## [1.3.1] — 2026-12-25
- Fixed `harness-update.mjs --apply` so it downloads and extracts the latest GitHub Release archive automatically when `--from` is omitted — no local clone required on target machines worldwide.

## [1.3.0] — 2026-12-25
- Added Section 7 to `CORE_PROTOCOL.md` (cross-cutting governance, NOT a new pillar): **GMUD Triad** (*Grill Me with Docs* using `backlog-specialist` + `development-specialist` + `challenger-specialist`), **Mandatory Audit Bundle**, **real-layer status taxonomy** (`domain_only` | `vertical_slice_local` | `homolog_integrated` | `production_ready`), **open `TECH-DEBT.md` count**, **mandatory E2E specialist delegation**, **desktop+mobile screenshot inspection**, and **automated anti-mojibake DOM assertions**.
- Updated `config/roles-catalog.v1.json` so `challenger-specialist` requires `BACKLOG.md` and `.harness/TECH-DEBT.md` alongside `PRODUCT-BRIEF.md`, `ARCHITECTURE.md`, and `PROFILE.md`.

## [1.2.1] - 2026-12-25
- Patch release consolidating 42/42 aligned skills (added 8 `product-specialist` skills to `skills-registry.v1.json`, mapped 8 Frontend/UI/UX/A11y/SEO/E2E skills to `roles-catalog.v1.json`, renamed stale `master` to `orchestrator`).
- Hardened `harness-update.mjs --apply` to check `curated_skills` physically and fail closed on missing/empty `SKILL.md`.

## [1.2.0] - 2026-12-25
- Added 8 curated Frontend/UI/UX/A11y/SEO/E2E skills (`frontend-patterns`, `accessibility`, `frontend-a11y`, `e2e-testing`, mandatory `ui-demo`, `frontend-design`, `webapp-testing`, `web-quality-seo`) mapped into `roles-catalog.v1.json`.
- Added Vertical Slices, Surface Completeness on MVP Close, and No Dev Status Dashboard rules in `CORE_PROTOCOL.md`.
- Hardened `harness-update.mjs --apply` to fail closed if any `curated_skills` `SKILL.md` is missing or empty.
- Fixed stale `master` role_id references to `orchestrator` in `skills-registry.v1.json`.

## [1.1.0] - 2026-12-25
- Added Section 6 (cross-cutting protocol/gate, NOT a new pillar): Local Runtime, E2E Test Pyramid & Operator-First Handoff (`local_runtime_mode`, `--mvp-close`).
