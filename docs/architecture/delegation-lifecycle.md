# Delegation lifecycle and retries

`delegation-lifecycle.mjs` gives the Master an explicit lifecycle around the
executor adapter. Each registration creates one immutable attempt record:
`queued` → `running` → a terminal state (`succeeded`, `needs_input`, `failed`,
`timed_out`, `cancelled`, or `rejected`).

The lifecycle never turns an unavailable host bridge into a success. A dispatch
failure becomes `rejected`; a wait/cancel adapter failure becomes `failed` with
an executor-specific failure code; a local wait deadline becomes `timed_out`.
The reason and adapter limitations remain attached to the attempt.

A retry is permitted only from `failed`, `timed_out`, `cancelled`, or
`rejected`. It has a new `delegationId`, increments `attempt`, and stores
`retryOf` pointing to the original record. Earlier attempts are retained by
`listAttempts()` and cannot be overwritten.

This H2 component is deliberately an in-process state coordinator. H3 will
write the returned immutable attempt records and append-only transition events
to canonical run artifacts, including recovery after process interruption.
