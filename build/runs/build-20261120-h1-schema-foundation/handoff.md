# Handoff — build-20261120-h1-schema-foundation

H1-02 is complete. JSON Schema Draft 2020-12 is the canonical contract format. Version 1 defines source/workspace identity, Harness source build state, managed-target project manifests and installation records. Fixtures include valid and deliberately invalid documents, and the dependency-free validator checked all eight examples.

The current source artifacts remain YAML by bootstrap design. A future configuration loader must parse YAML into this same contract model and use a pinned full JSON-Schema validator before accepting untrusted project configuration.

The next ready item is `H1-03`: formalize contracts for agents, pipeline definitions/instances/stages, delegations, runs, events, handoffs, evidence and providers.
