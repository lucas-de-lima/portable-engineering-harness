# Command: On-Demand Security Audit

1. Delegate to the real **`security-specialist`** (`read_only`, `fresh_adversarial`) with its curated skills from `.harness/roles/roles-catalog.json` (and `.harness/SECURITY-BASELINE.md` as reference).
2. Audit the requested scope (or recent diff / lockfiles / CI workflows) across OWASP Top 10:2025, Supply Chain 3 Gates, and LLM/Agentic 2026 if applicable.
3. Run available local deterministic scanners (`npm audit`, `govulncheck`, `pip-audit`, `osv-scanner`) or mark `supply_chain_advisory_status: unverified_offline`.
4. Present findings grouped by `CRITICAL` / `HIGH` / `MEDIUM` / `LOW` with concrete exploit paths and testable remediation criteria.
