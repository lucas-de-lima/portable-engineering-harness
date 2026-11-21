# Contextual instruction and artifact loading

H2-04 makes durable artifacts, rather than an agent transcript, the recovery
path for a Harness build session.

## Initial build context

Before selecting or modifying a work item, the loader reads these source-root
artifacts in this order: `AGENTS.md`, `MEMORY.md`, `LOG.md`, and
`harness-build.yaml`. It then verifies that the requested work item equals the
persisted `next_ready_item`, reads that exact row from the canonical blueprint
plan, and reads the current/previous run handoff supplied by the coordinator.
Each returned item carries path, byte count, modification time, and SHA-256.

Missing, oversized, non-file, or root-escaping artifacts fail explicitly. The
loader has no fallback to conversation history or auxiliary memory.

## Subsequent task context

Later task reads call `loadTaskArtifacts` with explicit, source-root-relative
references. It loads only those artifacts; it does not rescan the repository,
replay `LOG.md`, or hydrate a transcript. A coordinator is responsible for
selecting references based on the active task and recording them in the run.

The current local adapter reads UTF-8 local files only. External memory,
providers, and graph indexes remain separate capabilities and cannot silently
be substituted for canonical source artifacts.
