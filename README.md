# Portable Engineering Harness

Portable, project-agnostic, AI-first engineering workflow and multi-agent governance system (zero external runtime dependencies).

## Status & Capabilities (`v1.6.0` — `ready_for_target_use`)

- **Orchestrator Hard-Lock Architecture:** Pinned root `AGENTS.md` routing kernel (immune to context compaction), Turn-0 Intent Triage Matrix, 1-command deterministic delegation packager (`harness-delegate.mjs`) with surface-filtered skills (`2`–`5` skills per call instead of `12`), physical `read_only` / `test-specialist` scope enforcement, and SHA-256-sealed **Subagent Receipts**.
- **Six Specialist Pillars + Adversarial Verification:**
  - **Pillars:** `product-specialist`, `architecture-specialist`, `engineering-specialist`, `security-specialist` (cross-cutting Shift-Left + Shift-Right), `backlog-specialist`, and `development-specialist` + **`test-specialist`** (independent TDD `Red` authoring).
  - **Cross-Cutting Verifiers (`fresh_adversarial`):** `challenger-specialist`, `review-specialist`, **`qa-specialist`** (independent AC traceability & E2E audit), and `release-readiness-specialist`.
- **Self-Contained Global Release Bundle:** Every GitHub Release publishes `harness-bundle-vX.Y.Z.tar.gz` + `SHA256SUMS.txt` containing `.harness/upstream/` and all **42 commit-pinned, SHA-256-verified curated `SKILL.md` files** + `NOTICE.md`. Any project worldwide can install or upgrade atomically via `harness-update.mjs --apply`.
- **Configurable Project Versioning (`versioning.mode`):** Supports `feature_pr` (default agile), `homolog_stage`, `enterprise_gmud_cherrypick`, and `single_branch_snapshot`, enforced by managed Git hooks (`harness-install-hooks.mjs`) and `verify-git-gate.mjs`.
- **Production Stop Boundary:** Prepares homologation packages and GMUD readiness evidence; never deploys to production autonomously.

## Core CLI Operations (Inside a Managed Target Project)

```bash
# Unified health, skill SHA-256, hooks & Pillar ROI telemetry check
node .harness/upstream/scripts/harness-doctor.mjs --target .

# Prepare surface-filtered specialist delegation brief + mint Lease
node .harness/upstream/scripts/harness-delegate.mjs prepare --target . --role test-specialist --task US-01 --tier T1

# Seal cryptographic Subagent Receipt on completion
node .harness/upstream/scripts/harness-delegate.mjs complete --target . --lease <lease-id> --verdict succeeded --skills-read tdd,to-spec

# Verify branch, runner, SHA lock, and Shift-Right receipts before closing a story
node .harness/upstream/scripts/verify-delivery-gate.mjs --target .

# Check and apply global Harness updates atomically from GitHub Releases
node .harness/upstream/scripts/harness-update.mjs --target . --check
node .harness/upstream/scripts/harness-update.mjs --target . --apply
```
