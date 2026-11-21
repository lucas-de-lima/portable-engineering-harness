# Proportional pipeline composition

H3-06 accepts a request with explicit required stages, inputs, outputs,
terminal conditions, run ID and provenance sources. It evaluates reusable
pipelines first. A reusable graph is eligible only when it passes H3-05,
contains the requested stages and their dependency closure without unrelated
stages, matches the requested input contract, and satisfies requested output
and terminal-condition contracts.

The smallest eligible reusable graph wins, with a stable reference tie-break.
Invalid or oversized candidates are recorded in `rejected_candidates`; they
are not silently treated as eligible. If none qualifies, the composer builds
the minimum dependency closure from the stage catalog and validates the
result with H3-05 before returning it.

Every decision records a rationale, selection reference, provenance,
execution order and SHA-256 snapshot fingerprint. The local snapshot adapter
persists canonical JSON under the run using its content hash in the path and
verifies that hash on recovery. A stored snapshot is evidence of the exact
composition input, not a promotion to a project/upstream pipeline. Promotion
and pipeline-instance lifecycle remain later work.

The request's `inputs` are the only permitted external inputs. If a selected
stage requires an external input that the request did not declare, composition
fails with `composition_input_unprovided` instead of silently expanding the
request contract.
