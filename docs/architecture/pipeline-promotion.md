# Pipeline Promotion

A temporary pipeline remains a run-local proposal until an explicit promotion request is reviewed and authorized.

The promotion contract links the source composition and snapshot, declares project or upstream destination, records run-independent generalization, and stores SHA-256 review evidence. The source pipeline must have `kind=temporary`.

Promotion requires the release-1 `promote_project_pipeline` authority: only the `lucas` actor is allowed, and the authorization must name the exact target scope. Missing evidence, changed evidence, outside-root evidence, scope mismatch, unauthorized actors, or automatic promotion are rejected.

The local adapter persists review-required, promoted, and rejected states under the same stable promotion ID. Repeated persistence is idempotent; promoted/rejected are terminal; no terminal state can regress.
