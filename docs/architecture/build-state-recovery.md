# Build-state recovery and work-item selection

The source build uses `harness-build.yaml` as durable identity and status,
`24_PLANO_MESTRE_DE_CONSTRUCAO_DO_HARNESS.md` as the authoritative ordered
backlog, and run records as evidence for active execution. The recovery
application reads only the needed scalar fields, item statuses, and plan table
rows; it is deliberately not a general YAML parser.

Recovery fails closed when workspace identity is not `harness_source` /
`harness_build`, the plan is missing or malformed, a dependency references an
unknown item, an active run disagrees with active work, or the declared next
item conflicts with the earliest dependency-ready item.

An in-progress work item with a matching active run is resumed before selecting
new work. Without an active item, selection follows plan order and requires all
dependencies to be durably `done`. The CLI
`node src/composition/build-state-cli.mts` prints the recovered decision and
its state/plan provenance; it never consults conversation history.

The reader supports the manifest's current top-level scalars, `work_items`
statuses and the build plan's task-table subset only. Unsupported forms are not
silently guessed.
