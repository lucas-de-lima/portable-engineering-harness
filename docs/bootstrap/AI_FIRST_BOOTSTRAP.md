# AI-first project bootstrap

Use this document when an operator asks a compatible coding agent to install or onboard a repository with the Portable Engineering Harness. It is executor-neutral.

## Two-phase boundary: Physical Installation vs. AI-First Onboarding

- **Phase A — Physical Harness Installation (Copy/Vendor of the portable payload):**
  - When asked to install the Harness into a target project (including from the blueprint or `harness_source`), copy **only** the portable, stack-agnostic Harness payload into `<target>/.harness/` (with `project-manifest.yaml` set to `onboarding_status: pending` and `work_mode: onboarding`, `AGENTS.md`, `MEMORY.md`, `LOG.md`, `blueprint/` including `providers.snapshot.json`, `roles/roles-catalog.json`, `skills/skills-registry.v1.json` + curated `SKILL.md` files, and reusable runtime helpers/schemas), plus a thin root `AGENTS.md` pointer and `.gitignore` exclusions (`.harness/runs/`, `.harness-local/`).
  - Do **not** copy `harness_source` build artifacts (`.git`, `harness-build.yaml`, `build/`, internal `scripts/test-h*`), do **not** run target discovery, and do **not** generate `PROFILE.md`, `ARCHITECTURE.md`, or stack-specific runners during Phase A.
- **Phase B — AI-First Onboarding (Progressive discovery below):**
  - Executed **exclusively** by the agent in a session opened directly in the target repository.

## Start with the agent, not an installer

State that you will lead discovery progressively. First establish the repository root, Git state, uncommitted work, and whether the operator permits creation of `.harness/` and thin native instruction pointers. Do not overwrite files or run an installer before this conversation happens.

Classify each material claim as `OBSERVED`, `INFERRED`, `CONFIRMED`, or `UNKNOWN`, and cite the file, command, or operator response that supports it. Directory names, graph edges, and model output are never sufficient on their own to confirm architecture.

## Progressive discovery (Passes 0–7)

0. **Pass 0 — Product Discovery (Ideação e Visão de Produto):**
   - If product docs or code already exist, ask the operator in plain, concise language whether to run Product Discovery anyway or go straight to repository boundaries and technical discovery.
   - If the directory is empty/greenfield, enter Pass 0 directly (do not assume `README`, manifests, or `git init` exist).
   - **Mandatory delegation:** The **Orchestrator** (`orchestrator`) must **not** roleplay as Product Manager — delegate to the real **`product-specialist`** subagent with its assigned `SKILL.md` paths (`grill-me`, `product-brainstorming`, `write-spec`, and optional on-demand skills from `anthropics/knowledge-work-plugins`).
   - Adapt naturally to **3 input tiers**: (1) *mini-briefing* → `product-brainstorming` + `grill-me` from scratch; (2) *medium briefing* → extract what is already answered and interview only gaps; (3) *raw dump* (long dictation, huge text, or N attachments) → distill a structured mirror (*facts, assumptions, contradictions, gaps*), confirm it, then `grill-me`.
   - Run **`challenger-specialist`** at the end of the consolidated Pass 0 package (anti-goals, MVP vs. future, business risks). Exit criterion: a **`PRODUCT-BRIEF.md`** confirmed by the product owner / operator.
1. Use native agent tools for the smallest useful orientation: root files, README, existing instructions, Git status (or note `git init` pending), and likely manifests. Also read `.harness/blueprint/providers.snapshot.json`, `.harness/roles/roles-catalog.json`, and `.harness/skills/skills-registry.v1.json` (when present), and query `ai-memory` (when available) for prior project context — explicitly reporting if no prior entries exist or if `ai-memory` is unavailable.
2. Choose the next files or harmless commands based on that evidence. Read only relevant manifests and representative source/test paths; do not scan all source files.
3. Decide explicitly whether structural intelligence (`CodeGraph`, `Graphify`) would help. **Always report this decision to the operator** — if deferred or skipped (for example, an empty repository with no source code yet), explain why instead of silently omitting it. If yes, explain the scope, coverage, revision, ignored paths, and limitations before running a provider.
4. **Orchestrate Pillars & Curated Skills (No Agentic Vibe Coding):** Act as **Orchestrator** (`orchestrator`) and delegate product, architecture, engineering, and backlog proposals to real specialist subagents (`product-specialist`, `architecture-specialist`, `engineering-specialist`, `backlog-specialist`) equipped with the curated skills in `.harness/skills/` (or declare the runtime limitation explicitly if subagent delegation is unsupported). **Non-negotiable:** every Orchestrator delegation MUST pass the exact `.harness/skills/curated/<skill_id>/SKILL.md` paths mapped to that `roleId` in `.harness/roles/roles-catalog.json`, and every specialist subagent MUST read its assigned `SKILL.md` files before responding (never act on role-name prompting alone).
   - **Constructive-challenge gate (`challenger-specialist`, end-of-pillar before handoff):** A dedicated `challenger-specialist` (`cross_cutting`, `read_only`, with `grill-me`, `grill-with-docs`, `change-impact`, `agent-security-hardening`) critiques each pillar's consolidated proposal **at the end of that pillar** before handoff to the Orchestrator (if the host runtime does not allow nested delegation, the pillar emits `challenge_pending` and the Orchestrator **mechanically routes** it without judging technical merit). Do **not** passively accept outdated versions, legacy stacks, or old doc choices as absolute truth — **unless** the operator explicitly stated from the outset to preserve them (and even then, confirm with the operator). The Orchestrator receives `initial_proposal → challenger_critique → adjusted_proposal_or_open_tradeoffs` and synthesizes a **"Critical Challenges / Risks / Modernization"** section before locking `CONFIRMED`, without editing code or upgrading dependencies without explicit approval.
   - Propose the project profile, architecture evidence, glossary, conventions, and the observed/configured state of **every** provider in `.harness/blueprint/providers.snapshot.json` (explaining any deferred/unconfigured item). Ask before creating project files or native pointers. During `pending` onboarding, record `OBSERVED` discovery facts in `LOG.md`. Only after explicit owner approval, promote profile and architecture baselines to `CONFIRMED` in canonical local `.harness/` artifacts (`.harness/MEMORY.md`, `PROFILE.md`/`ARCHITECTURE.md`, or local `decisions/`) — auxiliary `ai-memory` entries do not replace canonical project files.
5. Validate any accepted writes before marking `onboarding_status: completed` — and complete onboarding **separately before** executing any backlog implementation story (never bundle onboarding completion and feature/story delivery such as `US-01` into one unconfirmed batch):
   - Confirm `.gitignore` exists and ignores runtime/ephemeral paths (`.harness/runs/`, `.harness-local/`, local caches/artifacts).
   - Confirm `.harness/project-manifest.yaml` and committed `.harness/` files do not store machine-specific absolute host paths (prefer `.harness/blueprint/providers.snapshot.json` and portable references).
   - Confirm a thin root-level `AGENTS.md` (and executor-native pointers such as `.agents/rules/` or `CLAUDE.md` when applicable) exists at the repository root and points to `.harness/AGENTS.md` so fresh sessions never bypass the Harness.
   - Confirm `.harness/AGENTS.md` includes a mandatory **Daily Delivery Protocol** (before editing code on any task: read `.harness/MEMORY.md`/`PROFILE.md`/`ARCHITECTURE.md`, define Spec/ACs, run **`challenger-specialist`** (`read_only`, with `grill-me`, `grill-with-docs`, `change-impact`, `agent-security-hardening`) at the end of each planning/assessment pillar — or via `challenge_pending` mechanical routing by Master if nested delegation is unsupported — apply TDD Red → Green, delegate independent review without write scope, run the local deterministic runner, emit OTel or indexed fallback, and update `.harness/MEMORY.md`/`LOG.md`).
   - Report evidence, assumptions, unknowns, configured/unconfigured integrations, and the next action.

## Optional bounded helper

`src/composition/bootstrap-cli.mjs` is an inspectable helper, not an installer:

```powershell
node <harness-root>/src/composition/bootstrap-cli.mjs brief
node <harness-root>/src/composition/bootstrap-cli.mjs orient --root <project-root>
node <harness-root>/src/composition/bootstrap-cli.mjs inspect --root <project-root> --path package.json
```

`orient` lists one directory level and identifies only candidate names. `inspect` reads only explicit, root-relative regular files up to 128 KiB and emits hashes plus bounded package metadata. Both commands are read-only, non-recursive, and offline. The agent interprets the output; neither command creates a profile, chooses an architecture, installs dependencies, executes project code, or uploads data.

## Reusable target runner & OTLP protobuf exporter

Target-local runners (`.harness/runner.mjs`) should reuse `src/adapters/local/target-runner.mjs` (`runTargetChecks`) and `src/adapters/local/otlp-proto-exporter.mjs` (`encodeExportTraceServiceRequest`, `exportOtlpProtoTraces`) parameterized by project-approved commands, rather than reimplementing `run.json`, `events.jsonl`, `evidence-index.json` (aligned with `schemas/v1/run-artifacts.schema.json`), `checkpoint.json`, `handoff.md`, or OTLP protobuf serialization (`application/x-protobuf` for Phoenix `/v1/traces`) from scratch.
