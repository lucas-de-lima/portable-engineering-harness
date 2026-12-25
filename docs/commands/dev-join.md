# Command: Team Member Local Setup (`dev-join`)

Use when a 2nd developer clones a repository that already has `onboarding_status: completed` in `.harness/project-manifest.yaml`.

1. **Do NOT re-run onboarding Passes 0–7** and do not overwrite confirmed baselines (`PRODUCT-BRIEF.md`, `PROFILE.md`, `ARCHITECTURE.md`, `SECURITY-BASELINE.md`).
2. Confirm Workspace Trust (`node .harness/upstream/scripts/verify-workspace-trust.mjs --target . --trust` after operator approval).
3. Verify local toolchains declared in `.harness/PROFILE.md` and local providers in `.harness/upstream/blueprint/providers.snapshot.json` (or `.harness/blueprint/providers.snapshot.json`).
4. Initialize `.harness-local/` caches and local structural indexes (CodeGraph/Graphify) if enabled.
5. Run `node .harness/runner.mjs` once to verify the local environment is green and report readiness.
