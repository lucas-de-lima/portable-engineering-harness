# Project storage layout

H3-01 defines the Harness's storage boundary for source and managed-target
work. The canonical layout is repository-backed and recoverable. Local runtime
state is ignored by Git and removable. External services are declarative until
their adapters are explicitly configured.

## Artifact classes

- `canonical`: versioned project state, memory, decisions, runs, evidence and
  the owner-facing backlog/governance/engineering/QA directories.
- `local`: executor metadata, caches, backups and temporary command output.
- `external`: state owned by a configured episodic-memory, trace or model
  provider.
- `regenerable`: cache, temporary, index or generated data that can be rebuilt
  from canonical sources.
- `unclassified`: rejected by H3-01 callers until explicitly assigned by a
  reviewed manifest update.

The same physical directory may be listed as local and regenerable; its
classification precedence is local, then regenerable, then external, canonical.
`H3-01` does not implicitly configure an external service.

## Atomic writes

Writes are validated before replacement when a validator is supplied. The
adapter writes a sibling temporary file, validates by caller policy, then
renames it to the destination. Invalid content never creates or overwrites the
destination through this API.

Canonical recovery prefers Git-backed artifacts and evidence hashes, then local
backups. Secrets, raw credentials and authentication material must never enter
canonical or backup storage.
