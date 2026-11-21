# Pipeline instance lifecycle

H3-07 creates a per-run instance linked to the exact H3-06 composition snapshot.
The instance preserves each stage's status, dependency gate, attempt history,
input/output references, completion evidence, and append-only transition
history. Mutable state is written atomically and each persisted state carries
a SHA-256 integrity value; older transitions cannot be removed or rewritten.

A stage starts only while its run is active and all dependencies succeeded.
Completion requires every declared output with a SHA-256 reference and at least
one gate-evidence reference. Repeating an operation with the same operation ID
and command is idempotent; reusing that ID for a different command fails.
The instance also retains the request's required pipeline outputs; a run cannot
complete without producing them, and a stage that produces a required output
cannot be skipped.

Runs can pause while retaining an in-flight stage and resume without starting
that stage again. Retries are bounded by a per-stage attempt limit and require
new evidence. When the limit is exhausted, the configured exception route
fails or cancels the run, or moves it to `needs_input`. Resuming an exhausted
`needs_input` route requires explicit resolution evidence and authorizes one
additional bounded attempt. Downstream stages remain blocked until their
dependencies succeed.

Skipping is disabled by default. It requires a per-instance `skippable`
control and an authorization reference; stages with dependents cannot be
configured as skippable. A new pipeline definition is never written over the
snapshot; any future revision must remain linked to the original instance and
be reviewed.

Definition changes are represented by a separate, content-hashed review
proposal that links the source instance/snapshot to a proposed snapshot and
review evidence. Proposals require a paused or `needs_input` run; the lifecycle
does not apply them. Review authority and decisions are handled by H3-08.
