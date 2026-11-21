# Project and run state machines — v1

The machine-readable transition policy is `schemas/v1/state-machine-policy.json`.

Project state represents the durable lifecycle of a managed target. Run state represents a particular execution. A paused or failed run does not mutate the project lifecycle by itself. Installation without a request reaches `waiting_for_request`; no transition authorizes production deployment.

```text
uninitialized → discovery_in_progress → baseline_recorded
  → waiting_for_request → request_ready → architecture_in_progress
  → awaiting_architecture_approval → architecture_baselined
  → backlog_ready → engineering_ready → development_in_progress
  → verification → homologation_ready → homologation_pending → homologated
  → gmud_pending → gmud_authorized (only if the project requires GMUD)
```

Any direct transition not listed in the policy is rejected with `invalid_state_transition`. Architecture reopening is not an edge in the normal graph: it creates a new approved baseline revision only after the authority policy accepts the reopening package.

For effects, the event ID/idempotency key is checked before work: repeated requests return an existing effect/result or a recorded no-op. A retry is a linked new run/delegation attempt; it never overwrites a failed/cancelled history.
