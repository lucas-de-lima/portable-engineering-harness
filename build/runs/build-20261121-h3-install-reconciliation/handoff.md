# Handoff — H3-09

Status: in progress; start checkpoint.

H2-03 workspace/work-mode resolution and H3-01 project storage are complete.
H2-02 provides an AI-first bootstrap brief and bounded read-only discovery.
Existing `schemas/v1/installation-record.schema.json` defines an installation
record, but no reconciliation application or local adapter exists yet.

Implement H3-09 from the build plan: idempotent installation/reconciliation
through the AI-first workflow. A wrong toggle must not trigger reinstall or
overwrite. Use artifact hashes and timestamps as evidence, preserve conflicts,
and record decisions. Do not execute managed-target writes or external
provider side effects in this source build run.
