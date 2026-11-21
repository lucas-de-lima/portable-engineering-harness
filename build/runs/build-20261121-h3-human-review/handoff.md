# Handoff — H3-08

Status: completed.

H3-07 is complete. Its final regression evidence is in
`build/evidence/h3-07-final-validation.txt`. H1-05 authority policy is also
complete at `schemas/v1/authority-policy.json`.

H3-08 implements grouped questions, policy-derived decision authority, explicit
evidence-backed escalation, append-only decisions, bounded response deadlines,
and explicit timeout transitions. Pinned policy drift, unauthorized actors,
missing/outside-root/tampered evidence, late responses, and production requests
fail closed. Full H2/H3 regressions and 32 schema-contract fixtures passed; see
`build/evidence/h3-08-final-validation.txt`.

Limitations: no live notification channel or human identity provider is
configured. The local API checks actor labels against H1-05 but does not bind
them to a real person's identity. A trusted host attestation is required before
this flow is used for real approvals. H3-08 does not apply revisions or deploy.

Next: H3-09, idempotent installation/reconciliation through the AI-first
workflow. A bad toggle must not reinstall or overwrite; artifacts and
timestamps must determine state with an auditable log.
