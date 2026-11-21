# Handoff - H3-10

Status: completed; final checkpoint.

H3-10 adds explicit, review-gated promotion of temporary pipeline definitions to project or upstream targets. A promotion proposal is immutable, content-addressed, linked to the source run snapshot, and requires declared reusable inputs/outputs and removal of run-specific fields.

The local adapter requires project-contained SHA-256 review evidence, permits only Lucas to approve the `promote_project_pipeline` action, and verifies the declared target scope. Repeated persistence is idempotent; review-required can transition only to promoted or rejected; terminal states cannot regress. Missing, changed, outside-root, or conflicting evidence fails closed.

Focused H3-10 validation passed. H4-01 is the next ready item: define the initial specialist catalog and role contracts.
