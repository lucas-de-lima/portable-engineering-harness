# Run events, evidence, checkpoints and handoffs

H3-03 persists run artifacts under `build/runs/<run-id>/`:

- `events.jsonl`: append-only event stream, with unique event IDs and no free
  payload field. Secrets are prohibited, and extra fields are rejected so raw
  content cannot be smuggled into event records.
- `evidence-index.json`: stable evidence IDs, project-relative paths, result,
  observation time, provenance sources and a SHA-256 snapshot of each file.
- `checkpoint.json`: current run status, summary, completed references,
  remaining work, next action, build-state reference and evidence references.
- `handoff.json`: machine-readable handoff for a later session; the existing
  human-readable `handoff.md` remains the operator-facing summary.

Checkpoint, evidence-index and handoff writes validate serialized JSON before
atomic replacement using the H3-01 local storage adapter. Event writes append
records and refuse malformed existing logs, duplicate IDs, invalid event
contracts and secret classification. Corrections are appended as new events;
existing events are never rewritten.

The append-only event implementation assumes one writer per run. It does not
provide a cross-process lock. External memory and trace services remain
unconfigured.
