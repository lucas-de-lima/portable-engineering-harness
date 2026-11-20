# Handoff — build-20261119-h0-storage

## Completed

`H0-06` defines the Harness-source storage boundary. Versioned repository artifacts are canonical. Caches, local session metadata, temporary data, backups, and secrets are explicitly local-only and ignored by Git.

## Recovery behavior

Future state writes must validate a temporary sibling before atomic replacement where supported. Migrations create a local backup first. Recovery prefers canonical committed artifacts and evidence hashes, then a local backup.

## Limits

No external memory, observability, or model service is configured or claimed functional. Target projects will receive an independent policy/manifest rather than inheriting source-repository state blindly.

## Next action

Continue with `H0-03`: an observed Codex Desktop delegation probe is required before this executor is marked supported.
