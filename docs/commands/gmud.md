# Command: GMUD Release Promotion (Cherry-Pick from `main`)

1. Confirm which approved stories/commit SHAs from `homolog` the operator wants to promote.
2. **Never bulk-merge `homolog` into `main`.**
3. Delegate to **`release-readiness-specialist`** to:
   - Create `gmud/<gmud-id>-<slug>` directly from `main`.
   - Run `git cherry-pick -x <commit-sha>` for each approved item (stop and escalate on any conflict).
   - Run `node .harness/runner.mjs` on the GMUD branch to verify build/tests on the exact promotion set.
   - Draft `.harness/gmuds/<gmud-id>.yaml` with `operator_approved: false` and request explicit operator authorization.
4. Only after explicit operator approval (`operator_approved: true`, `status: active_promotion`), verify `node .harness/upstream/scripts/verify-git-gate.mjs --target . --branch main` and merge `gmud/<gmud-id>-<slug>` into `main`. Stop before production deployment.
