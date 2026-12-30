# AI-First Project Bootstrap

Use this document when an operator asks a compatible coding agent to install or onboard a repository with the Portable Engineering Harness. It is executor-neutral.

## Two-Phase Boundary: Physical Installation vs. AI-First Onboarding

- **Phase A — Physical Harness Installation (Copy/Vendor of the portable payload):**
  - Deploy the self-contained Harness bundle (`harness-bundle-vX.Y.Z.tar.gz` or `build-release-bundle.mjs`) into `<target>/.harness/` (with `project-manifest.yaml` set to `schema_version: 2`, `onboarding_status: pending`, `work_mode: onboarding`, `.harness/upstream/`, `.harness/upstream-lock.json`, `.harness/skills/curated/*/SKILL.md`, `.harness/skills/NOTICE.md`), plus the root `AGENTS.md` **Orchestrator Hard-Lock Kernel** and `.gitignore` (`# HARNESS:START .. # HARNESS:END`).
  - Do **not** copy `harness_source` internal build directories (`.git`, `harness-build.yaml`, `build/`, `scripts/test-h*`), do **not** run target discovery, and do **not** write `PROFILE.md`, `ARCHITECTURE.md`, or stack-specific runners during Phase A.
- **Phase B — AI-First Onboarding (Progressive discovery below):**
  - Executed **exclusively** by the agent in a session opened directly in the target repository.

## Start With the Agent, Not an Installer

Establish repository root, Git state, uncommitted work, and operator permission before modifying target files. Classify every material claim as `OBSERVED`, `INFERRED`, `CONFIRMED`, or `UNKNOWN`, citing the exact file, command, or operator response.

## Progressive Discovery (Passes 0–6)

0. **Pass 0 — Product Discovery (Ideation & Essence):**
   - Never refuse onboarding because a repository is non-traditional or hybrid; listen to the operator's goals and respect pre-existing conventions.
   - If product docs or code already exist, ask concisely whether to run Product Discovery or proceed to technical orientation. On empty/greenfield workspaces, enter Pass 0 directly.
   - **Mandatory delegation:** Never roleplay Product Manager inline — mint a lease via `node .harness/upstream/scripts/harness-delegate.mjs prepare --target . --role product-specialist --task pass-0 --phase onboarding` and delegate to **`product-specialist`** (`grill-me`, `product-brainstorming`, `write-spec`), adapting across *mini-briefing*, *medium briefing*, or *raw dump*.
   - Run **`challenger-specialist`** (`fresh_adversarial`) at the end of Pass 0 before locking **`PRODUCT-BRIEF.md`** as `CONFIRMED`. Confirm or suggest up to 5 provisional names (`working_title`, `project_name_status: provisional`), and confirm `language.docs_language` + `language.code_language`.
1. **Pass 1 — Bounded Orientation:** Inspect root files, README, instructions, Git status, `.harness/upstream/blueprint/providers.snapshot.json`, `.harness/upstream/roles/roles-catalog.json`, `.harness/upstream/skills/skills-registry.v1.json`, and `ai-memory` (when available).
2. **Pass 2 — Targeted Discovery:** Read only relevant manifests and representative source/test entrypoints; never scan all files blindly.
3. **Pass 3 — Structural Intelligence:** Explicitly decide and report to the operator whether `CodeGraph` / `Graphify` adds value (or why it is deferred/skipped).
4. **Pass 4 — Architecture, Engineering, Challenger & Shift-Left Security:**
   - Delegate via `harness-delegate.mjs prepare` to **`architecture-specialist`** and **`engineering-specialist`**, followed by **`challenger-specialist`** (`fresh_adversarial`).
   - Run **6th Pillar Shift-Left `security-specialist`** (`--phase shift_left`, `read_only`, `fresh_adversarial`): STRIDE + business-logic threat modeling, LGPD/PII classification, and **3-Gate Supply Chain vetting**, producing **`.harness/SECURITY-BASELINE.md`** and **`AC-SEC-*`** criteria.
   - Enforce **Context Isolation** (`continuity` vs. `fresh_adversarial`) and the **Delta Re-validation Gate** (`option_selected` vs. `delta_proposed`) on every operator decision.
5. **Pass 5 — Backlog, Versioning Mode & Native Tooling:**
   - Delegate to **`backlog-specialist`** (+ **`challenger-specialist`** critique!) to produce **`BACKLOG.md`** (Vertical Slices + early local Walking Skeleton + `AC-SEC-*`).
   - Confirm **`versioning.mode`** with the operator (`feature_pr` default agile | `homolog_stage` | `enterprise_gmud_cherrypick` | `single_branch_snapshot`) and `local_runtime_mode` (`full_local` | `partial_local` | `external_sandbox` | `not_feasible`).
   - Configure `.harness/runner.mjs` (reusing `.harness/upstream/scripts/target-runner.mjs` + `otlp-proto-exporter.mjs`), run `node .harness/upstream/scripts/sync-ide-wrappers.mjs --target .`, and install managed Git hooks via `node .harness/upstream/scripts/harness-install-hooks.mjs --target .`.
6. **Pass 6 — Project Identity, Git Bootstrap & Mechanical Onboarding Exit Gate:**
   - Resolve `project_name_status` to **`official`** (`project_name`, `project_slug`), ensure `git init` + initial baseline commit, offer the **3 remote GitHub options** (private + push, public + push, local-only) with **Presentable Repository Baseline** (root `README.md`, GitHub `description` + 4–6 `topics`), set `onboarding_status: completed` and `work_mode: delivery`, and **run `node .harness/upstream/scripts/verify-onboarding-gate.mjs --target .` + `harness-doctor.mjs --target .`** (must exit `0` before starting `US-01`!).
