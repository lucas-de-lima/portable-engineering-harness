# Command: GMUD / Release Promotion to `main`

1. Read `versioning.mode` from `.harness/project-manifest.yaml` and follow `.harness/upstream/protocols/VERSIONING_AND_GMUD_PROTOCOL.md`.
2. Confirm which verified stories / release scope the operator wants to promote.
3. Run the **GMUD Triad** (`backlog-specialist` + `development-specialist` + fresh adversarial `challenger-specialist` & `qa-specialist` over the full Audit Bundle), then delegate to **`release-readiness-specialist`** via `harness-delegate.mjs prepare --role release-readiness-specialist --phase gmud` to:
   - Prepare the release/GMUD branch (`gmud/<gmud-id>-<slug>` via `git cherry-pick -x` in `enterprise_gmud_cherrypick`, or validated release promotion from `homolog` in `homolog_stage`).
   - Run `node .harness/runner.mjs` on the promotion branch.
   - Draft `.harness/gmuds/<gmud-id>.yaml` with `operator_approved: false` and pause for explicit operator authorization.
4. Only after explicit operator approval (`operator_approved: true`, `status: active_promotion`), verify `node .harness/upstream/scripts/verify-git-gate.mjs --target . --branch main` and merge into `main`. Stop before production deployment.
