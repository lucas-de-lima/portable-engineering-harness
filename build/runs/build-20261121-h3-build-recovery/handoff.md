# Handoff — H3-04

H3-04 is complete. Recovery validates `harness_source` / `harness_build`,
parses the canonical build-state subset and the master-plan task table, resumes
only a matching active run, and selects work in plan order when all declared
dependencies are durably complete. Duplicate state keys, unknown dependencies,
stale next-item pointers, and run/work-item mismatches fail explicitly.

The source build manifest's duplicate active/next-state keys were found during
implementation and normalized. The recovery CLI was run against the actual
source repository and returned the active H3-04 run before closure. Tests also
verified selection of H3-04 and its next item H3-05 from fixture state.

Verification:

- H3-01 through H3-04 suites
- H2-02 through H2-09 regressions
- 22 schema-contract fixtures
- 8 state-transition invariants
- 5 authority/event/compatibility invariants
- MTS syntax, actual recovery CLI, and `git diff --check`

Next ready item: **H3-05 — pipeline graph schema and validator.**
