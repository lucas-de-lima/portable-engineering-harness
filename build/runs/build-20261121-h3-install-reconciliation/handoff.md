# Handoff — H3-09

Status: completed; final checkpoint.

H2-03 workspace/work-mode resolution and H3-01 project storage are complete.
H2-02 provides an AI-first bootstrap brief and bounded read-only discovery.
H3-09 implemented a pure reconciliation classifier and a local adapter that
hashes only explicitly named project-relative evidence, stores immutable
decisions, and appends one run event per request. Request-ID reuse with changed
evidence conflicts instead of replacing history. The tests verify toggle
safety, timestamp ordering, evidence drift, and idempotency.

All H2/H3 regressions passed, with 34 schema-contract fixtures, 8 transition
invariants, 5 authority/event/compatibility invariants, JavaScript syntax
checks, JSON parsing, and whitespace validation. See
`build/evidence/h3-09-final-validation.txt`.

The adapter never installs, modifies a managed target, authenticates the
operator, or contacts a provider. Consent, source revision, and Git-root
verification remain supplied workflow claims; trusted host attestation is
required before a real installation. Next ready item: H3-10, explicit
promotion of a temporary pipeline to a project/upstream.
