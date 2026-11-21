# Pipeline graph schema and validation

H3-05 validates a pipeline definition before execution. The schema covers
versioned pipeline/stage identity, purpose, type, provenance, declared pipeline
inputs, stage dependencies, roles, I/O contracts, and completion/failure/retry
policies.

The application validator also checks constraints that require repository
context: unique stage IDs, known dependency IDs, acyclic deterministic
topological order, registered roles with compatible pillars, required outputs,
unique output producers, and stage inputs supplied either by a pipeline input
or by a transitive dependency. A deterministic tool cannot claim agent roles;
agent and hybrid stages require registered roles.

Invalid graphs fail with a stable error code and are rejected before dispatch.
The validator does not compose or persist pipelines; proportional composition
is H3-06.
