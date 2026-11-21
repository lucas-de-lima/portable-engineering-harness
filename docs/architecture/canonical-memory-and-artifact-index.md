# Canonical memory and artifact index

H3-02 defines a repository-backed canonical memory index. It does not add an
external memory provider or claim synchronization with one.

## Domains

- `baseline`: architecture baseline and project identity.
- `backlog`: backlog and build-run selections.
- `decisions`: durable decisions and canonical memory.
- `engineering`: implementation evidence and engineering artifacts.
- `qa`: test evidence and QA reports.
- `governance`: homologation and release-readiness evidence.

Every domain has one named owner. Artifact references remain stable after
creation and include a SHA-256 hash and explicit provenance source.

## Recovery and validation

Index entries are accepted only for an existing file beneath the project root,
for a domain declared in the index, and in a path assigned to that domain.
Duplicate artifact IDs and paths are rejected. Outside-root, missing, mismatched,
and unknown-domain references fail without replacing prior index state.
