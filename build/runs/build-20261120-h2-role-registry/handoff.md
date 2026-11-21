# Handoff — H2-06

H2-06 is complete. The release-1 bootstrap role registry contains the Master
and one explicitly bounded specialist role for architecture, engineering,
backlog, and development. It is a coordination baseline, not the complete H4
specialist catalog.

Only the Master may construct a specialist delegation. The immutable request
requires a registered role, objective, non-empty context references, attempt,
the role's exact write scope, output contract, capability boundary, and
escalation policy. The Codex adapter passes those fields through its host
bridge. Missing bridge capability remains `not_dispatched`, rather than a
fictional agent result.

Verification passed:

- `node scripts/test-h2-06-role-registry.mjs`
- `node scripts/test-h2-05-executor-adapter.mjs`
- `node scripts/test-h2-04-context-loader.mjs`
- `node scripts/test-h2-03-workspace-resolution.mjs`
- `node scripts/validate-h1-02-fixtures.mjs`
- `git diff --check`

Next ready item: **H2-07 — wait/result/error/timeout/cancel/retry without losing an attempt.**
