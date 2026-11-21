# Handoff — build-20261120-h1-architecture

H1-01 is complete. The source now has an accepted reference architecture and an ADR that fixes the dependency direction: pure domain/contracts inward, application use cases through ports, concrete executor/provider/filesystem implementations as adapters, and only the composition layer wires host configuration.

The implementation language/runtime decision is TypeScript on a supported Node.js LTS runtime. No runtime, package manager or dependency has been installed yet; those choices will be pinned with the first executable scaffold.

The next ready work item is `H1-02`: versioned workspace/build-state/project-manifest/installation schemas, including valid and invalid examples and the distinction between `harness_source` and `managed_target`.
