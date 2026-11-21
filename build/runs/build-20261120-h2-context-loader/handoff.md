# Handoff — H2-04

H2-04 is complete. The local instruction loader reads `AGENTS.md`,
`MEMORY.md`, `LOG.md`, `harness-build.yaml`, the exact active-plan row, and a
specified handoff before selecting a build work item. It rejects a requested
item that differs from `next_ready_item` and returns SHA-256, byte count, and
modification time for every artifact.

Subsequent task reads require explicit, source-root-relative artifact paths;
traversal, missing paths, oversized files, and implicit transcript recovery
fail explicitly. The loader does not claim auxiliary-memory, graph, or
provider integration.

Verification passed:

- `node scripts/test-h2-04-context-loader.mjs`
- `node scripts/test-h2-03-workspace-resolution.mjs`
- a real-source/blueprint initial-loader invocation

Next ready item: **H2-05 — real executor adapter and capability report.**
