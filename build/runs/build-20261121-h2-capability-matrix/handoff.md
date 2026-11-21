# Handoff — H2-08

H2-08 is complete. The role capability matrix covers the Master and the four
release-1 specialist roles individually. It requires an explicit host/provider
inventory entry for each role-capability pair and otherwise emits
`unavailable`; roles never inherit a tool from the Master or from one another.

The current Codex Desktop/native-Windows host bridge does not expose such an
inventory. The recorded baseline is therefore 15 `unavailable` cells, with no
fictional success. H5 provider smoke work will add role-specific evidence to
this same model.

Verification passed:

- `node scripts/test-h2-08-capability-matrix.mjs`
- `node src/composition/executor-cli.mjs capability-matrix`
- H2-02 through H2-07 regression tests
- H1 schema/state/policy validation and `git diff --check`

Next ready item: **H2-09 — Master management synthesis and layered
escalation.**
