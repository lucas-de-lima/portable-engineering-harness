# Reference architecture — release 1

**Status:** accepted for H1-01
**Date:** 2026-11-20
**Scope:** executable Harness source, not an installed target-project instance

## Decision summary

Release 1 is a local-first, single-process command-line application with a small deterministic core. It uses the selected executor for real agent delegation, repository artifacts for canonical state, and adapters for every external capability. It does not introduce a central daemon, message broker, database, vector store or web service merely to coordinate the initial release.

The reference implementation uses **TypeScript on a supported Node.js LTS runtime**. TypeScript is selected for portable command-line execution, straightforward JSON/JSON-Schema validation, and a narrow adapter boundary around the executor and the local OmniRoute gateway. Runtime and dependency versions are pinned when the implementation scaffold is created; this architecture does not install them.

## Component boundaries

| Layer | Owns | Must not own |
|---|---|---|
| `domain` | IDs, immutable contracts, state vocabulary, policy decisions and validation-independent business rules | filesystem, network, executor SDKs, provider SDKs or environment variables |
| `application` | use cases: bootstrap, reconcile, compose pipeline, delegate, resume, record evidence and enforce gates | provider-specific protocol or raw CLI/process handling |
| `ports` | interfaces for artifact store, executor, model gateway, tools, knowledge, memory, skills and traces | concrete product integrations |
| `adapters` | Codex executor translation, filesystem/JSONL persistence, local OmniRoute protocol, Git/terminal and future provider integrations | product authority or pipeline policy |
| `composition` | CLI entrypoint, config loading, dependency wiring and process lifecycle | reusable domain logic |

Dependency direction is inward only: `composition → adapters → application → ports/domain`. `domain` depends on nothing outside its own source tree. An adapter can be replaced without changing pipeline definitions or policy evaluation.

## Processes and trust boundaries

```text
operator / executor entrypoint
  -> Harness CLI process (domain + application + adapter composition)
       -> repository artifact store (canonical, versioned)
       -> selected executor (real delegated specialists)
       -> local OmniRoute loopback gateway (separate process, when configured)
            -> allowlisted upstream provider/model
       -> optional local/external capability adapters
```

- The Harness CLI is the coordinator; it never turns an external provider, graph, memory service or trace backend into an authority for product decisions.
- A delegated specialist is a distinct executor-owned execution. Its output is accepted only through the delegation/result contract and referenced artifacts.
- OmniRoute is a separate local process and the sole initial path for `model.complete`. It binds to loopback by policy and can only use a local, secret-backed route allowlist.
- Repository content, graph results, memory, web results, skill text and agent output are untrusted inputs. They cannot expand tool permission, data scope or approval authority.

## Canonical layout

```text
src/
  domain/          # contracts, identifiers, state vocabulary and pure policies
  ports/           # capability interfaces
  application/     # orchestrated use cases
  adapters/        # filesystem, executor, gateway and tool implementations
  composition/     # CLI/bootstrap and dependency wiring
schemas/           # versioned JSON Schemas and migration declarations
fixtures/          # synthetic, non-secret test projects and runs
tests/             # unit, contract, integration and acceptance suites
docs/              # ADRs, architecture and operational evidence
build/             # durable build runs/evidence; transient subtrees ignored
.harness-local/    # ignored host-local sessions, provider route configuration and caches
```

The existing `build/` evidence is source-repository evidence, not the future runtime layout of a managed target. H1-02 defines the target manifest and installation layout separately.

## Configuration and data placement

| Class | Location | Versioned | Secret-safe rule |
|---|---|---:|---|
| Product defaults and schema compatibility | committed config/schema files | yes | no credential or endpoint with authority |
| Project instance manifest and canonical artifacts | managed target repository | yes | references/hashes over raw sensitive payloads |
| Local executor/gateway route settings | `.harness-local/` or OS secret mechanism | no | exact upstream provider/model, endpoint and key reference stay local |
| Secret values | OS/provider secret store or environment supplied at runtime | no | never copied to artifacts, logs, traces or backups |
| Caches/indexes/session data | local cache paths by runtime/OS | no | regenerable and never treated as canonical evidence |

Every model request carries a data classification and context budget before it reaches the gateway adapter. The adapter fails closed when its local route record is absent, not allowlisted for the class, unhealthy or unavailable.

## Initial source modules and ports

The first source modules will define these ports before integrating their implementations:

- `ArtifactStore`: read/write validated canonical artifacts, append events and create checkpoints.
- `ExecutorAdapter`: declare capabilities; create, wait for, cancel and collect a real delegation.
- `ModelGateway`: request an approved model profile through OmniRoute and return usage/route metadata without exposing secrets.
- `CapabilityProvider`: status/health/capability discovery with explicit `unconfigured`, `degraded` and `unavailable` states.
- `SkillCatalog`, `MemoryProvider`, `StructuralKnowledgeProvider`, `TraceExporter`: narrow capability contracts only.
- `ToolRuntime`: explicit filesystem, Git, terminal and MCP operations under executor policy.

Provider availability is a runtime fact, never inferred from a configuration file. The initial implementations may return `unconfigured`; they must not fabricate a result.

## Non-goals for this architectural increment

- Installing OmniRoute, selecting an upstream route, or making an external model call.
- Implementing a direct model-provider adapter.
- Introducing a shared database/service architecture.
- Supporting Linux or WSL2 before their executor probes.
- Installing the Harness into a target system or developing a target system.

## Consequences

- The core remains testable with fake ports and synthetic fixtures.
- Artifact schema and state-machine work can proceed before an external provider exists.
- The selected Codex/Desktop adapter remains the only release-1 executor reference, with known gaps preserved in the support matrix.
- A future direct-provider path, another executor, or a remote gateway requires an ADR and adapter implementation; it cannot become a hidden fallback.
