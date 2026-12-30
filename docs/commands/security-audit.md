# Command: On-Demand Security Audit

1. Prepare a fresh adversarial lease via `node .harness/upstream/scripts/harness-delegate.mjs prepare --target . --role security-specialist --task security-audit --phase audit`.
2. Delegate to the real **`security-specialist`** (`read_only`, `fresh_adversarial`) with its surface-filtered curated skills from `.harness/upstream/roles/roles-catalog.json` and `.harness/SECURITY-BASELINE.md`.
3. Audit the requested scope (recent diff, lockfiles, CI workflows, MCP configs) across OWASP Top 10:2025, Supply Chain 3 Gates, and LLM/Agentic 2026 where applicable; run local deterministic scanners (`npm audit`, `govulncheck`, `pip-audit`, `osv-scanner`) or record `supply_chain_advisory_status: unverified_offline`.
4. Ensure the specialist seals its receipt (`harness-delegate.mjs complete`) and present findings grouped by `CRITICAL` / `HIGH` / `MEDIUM` / `LOW` with concrete exploit paths and remediation criteria.
