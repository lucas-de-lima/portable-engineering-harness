# Command: Harness Doctor & Pillar ROI Telemetry

1. Run `node .harness/upstream/scripts/harness-doctor.mjs --target .`.
2. Report concisely in the operator's language:
   - Workspace Trust status, Harness version, `work_mode`, and `versioning.mode`.
   - Curated `SKILL.md` SHA-256 verification (`verified / total`) and `NOTICE.md` presence.
   - Managed Git hooks (`pre-commit`, `pre-push`) status; if missing in a Git repo, offer `node .harness/upstream/scripts/harness-install-hooks.mjs --target .`.
   - Open `TECH-DEBT.md` `LOW` items vs. `low_debt_cap` and Subagent ROI summary (`totalReceipts`, `blockingFindingsCaught`, breakdown by specialist role).
