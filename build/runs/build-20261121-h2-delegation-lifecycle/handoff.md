# Handoff — H2-07

H2-07 is complete. `src/application/delegation-lifecycle.mjs` creates one
explicit record for each delegation attempt and only permits these terminal
states: `succeeded`, `needs_input`, `failed`, `timed_out`, `cancelled`, and
`rejected`. Adapter failures retain a structured executor-specific reason.

Retries cannot erase history: the prior terminal attempt remains immutable and
the next record has a new delegation ID, incremented attempt number, and a
`retryOf` link. The test suite covers failed work followed by a cancelled retry,
a local wait deadline, and an unavailable dispatch bridge.

Verification passed:

- `node scripts/test-h2-07-delegation-lifecycle.mjs`
- `node scripts/test-h2-06-role-registry.mjs`
- `node scripts/test-h2-05-executor-adapter.mjs`
- `node scripts/test-h2-04-context-loader.mjs`
- `node scripts/test-h2-03-workspace-resolution.mjs`
- `node scripts/test-h2-02-bootstrap.mjs`
- `node scripts/validate-h1-02-fixtures.mjs`
- `node scripts/validate-h1-04-transitions.mjs`
- `node scripts/validate-h1-policy-contracts.mjs`
- `git diff --check`

Limitation: this lifecycle is deliberately in-process. H3 must persist its
records and append-only transition events before recovery across a restart can
be claimed.

Next ready item: **H2-08 — capability visibility for the Master and every
compatible specialist.**
