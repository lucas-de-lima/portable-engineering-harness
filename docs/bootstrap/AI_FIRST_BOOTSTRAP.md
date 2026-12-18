# AI-first project bootstrap

Use this document when an operator asks a compatible coding agent to onboard a repository with the Portable Engineering Harness. It is executor-neutral.

## Start with the agent, not an installer

State that you will lead discovery progressively. First establish the repository root, Git state, uncommitted work, and whether the operator permits creation of `.harness/` and thin native instruction pointers. Do not overwrite files or run an installer before this conversation happens.

Classify each material claim as `OBSERVED`, `INFERRED`, `CONFIRMED`, or `UNKNOWN`, and cite the file, command, or operator response that supports it. Directory names, graph edges, and model output are never sufficient on their own to confirm architecture.

## Progressive discovery

1. Use native agent tools for the smallest useful orientation: root files, README, existing instructions, Git status, and likely manifests.
2. Choose the next files or harmless commands based on that evidence. Read only relevant manifests and representative source/test paths; do not scan all source files.
3. Decide explicitly whether structural intelligence would help. If so, explain the scope, coverage, revision, ignored paths, and limitations before running a provider.
4. Propose the project profile, architecture evidence, glossary, conventions, and integration state (reading `.harness/blueprint/providers.snapshot.json` when present). Ask before creating project files or native pointers. During `pending` onboarding, record `OBSERVED` discovery facts in `LOG.md`. Only after explicit owner approval, promote profile and architecture baselines to `CONFIRMED` in canonical local `.harness/` artifacts (`.harness/MEMORY.md`, `PROFILE.md`/`ARCHITECTURE.md`, or local `decisions/`) — auxiliary `ai-memory` entries do not replace canonical project files.
5. Validate any accepted writes before marking `onboarding_status: completed`:
   - Confirm `.gitignore` exists and ignores runtime/ephemeral paths (`.harness/runs/`, `.harness-local/`, local caches/artifacts).
   - Confirm `.harness/project-manifest.yaml` and committed `.harness/` files do not store machine-specific absolute host paths (prefer `.harness/blueprint/providers.snapshot.json` and portable references).
   - Confirm a thin root-level `AGENTS.md` (and executor-native pointers such as `.agents/rules/` or `CLAUDE.md` when applicable) exists at the repository root and points to `.harness/AGENTS.md` so fresh sessions never bypass the Harness.
   - Confirm `.harness/AGENTS.md` includes a mandatory **Daily Delivery Protocol** (before editing code on any task: read `.harness/MEMORY.md`/`PROFILE.md`/`ARCHITECTURE.md`, define Spec/ACs, apply TDD Red → Green, delegate independent review without write scope, run the local deterministic runner, emit OTel or indexed fallback, and update `.harness/MEMORY.md`/`LOG.md`).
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
