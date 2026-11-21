# Handoff — H3-07

Status: in progress; intermediate checkpoint.

Implemented snapshot-linked pipeline instances, hashed durable state, an
append-only transition history, dependency/output/evidence gates, pause/resume
without restarting active attempts, bounded evidence-backed retries, and
explicit exception routes. H1-H3/H2 regressions and 28 contract fixtures pass.

Remaining: create a durable review proposal linked to the originating snapshot
whenever a pipeline definition changes. Approval authority validation is
reserved for H3-08; no pipeline-definition mutation is currently exposed.
