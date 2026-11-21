# Initial role registry and delegation dispatch

`src/application/role-registry.mjs` provides the release-1 bootstrap catalog:
one coordinating Master and one bounded specialist role for each of the four
pillars. This is intentionally not the final specialist catalog; H4-01 expands
it with the role-specific manifests and pipelines required for an integrated
target-project workflow.

The Master can create a delegation only for a registered specialist. Each
request requires an objective, explicit context references, attempt number,
the specialist's exact write scope, output contract, capability boundary, and
escalation policy. A caller cannot silently widen a role's write scope or use
the Master as a substitute specialist.

`dispatchDelegation` sends that immutable envelope to the executor adapter.
It reports `dispatched` only when the adapter returns `ok`; unavailable or
rejected host execution remains `not_dispatched` and is preserved for the
later run/event store. The registry makes no authority decision and never
grants architecture approval, homologation, GMUD, or production deployment.
