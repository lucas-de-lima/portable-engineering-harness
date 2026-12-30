# Delivery, Independent TDD (`test-specialist`) & Adversarial QA (`qa-specialist`) Protocol

> Loaded on demand during `work_mode: delivery` (`T0` / `T1` / `T2` execution). Does **not** create a new pillar; the 6 pillars remain unchanged.

## 1. Independent TDD Red -> Green & Parallel Shift-Right Matrix

| Tier | Scope | Mandatory Specialist Sequence |
|---|---|---|
| **`T0` (Fast-Path / Hotfix)** | `<= 3` files; zero changes to auth, DB/migrations, public API contracts, dependencies, CI, or MCP configs. | `development-specialist` (TDD `Red -> Green` for code) -> `node .harness/runner.mjs` -> `review-specialist` (`fresh_adversarial`; add `security-specialist` if any risk surface touched). |
| **`T1` (Standard Story `US-*`)** | Normal backlog delivery with executable code. | `test-specialist` (writes failing `Red` unit/integration tests from `BACKLOG.md` + `AC-SEC-*`) -> `development-specialist` (implements `Green` + refactor; **forbidden** from deleting, `.skip`-ping, or weakening `Red` assertions) -> `node .harness/runner.mjs` -> parallel `review-specialist` + `security-specialist` (+ `qa-specialist` when UI, E2E, or multi-component API integration is touched). |
| **`T2` (Architectural / High-Risk)** | New service, architecture change, auth/multi-tenant, or critical security surface. | Full 6 pillars + Shift-Left `security-specialist` + explicit Operator approval -> `test-specialist` (`Red`) -> `development-specialist` (`Green`) -> `node .harness/runner.mjs` -> parallel `review-specialist` + `security-specialist` + `qa-specialist`. |

- **Non-Code Deliverables in Non-Software or Hybrid Workspaces:** When `detectTouchedSurfaces` classifies a diff as `docs_only` and `has_executable_code: false`, apply the **Universal Floor**: independent `review-specialist` receipt (`fresh_adversarial` against canonical docs) + secret redaction + delivery log, without imposing synthetic software unit tests.

## 2. Role Separation in Verification & Shift-Right

- **`test-specialist` (`assigned_write`, `continuity`):** Translates `BACKLOG.md` ACs and `AC-SEC-*` into executable `Red` tests *before* production code exists. May only modify test/spec/fixture paths (`TEST_SPECIALIST_SCOPE_VIOLATION` fails closed on production edits).
- **`development-specialist` (`assigned_write`, `continuity`):** Implements production code to turn `Red` tests `Green`. Must escalate back through the Orchestrator if an acceptance test itself has a defect rather than mutating assertions unilaterally.
- **`review-specialist` (`read_only`, `fresh_adversarial`):** Audits architecture conformance, code quality, conventions, Vertical Slice completeness, and visual/UI polish (no placeholder/dev-status-dashboard slop).
- **`security-specialist` (`read_only`, `fresh_adversarial`):** Audits exploit paths, auth/RLS boundaries, secrets, OWASP 2025 / Agentic 2026, and Gate-3 differential lockfile/CI supply-chain risks.
- **`qa-specialist` (`read_only`, `fresh_adversarial`):** Audits requirement-to-test traceability (100% of `BACKLOG.md` ACs exercised), negative/error paths, **Zero Dead Controls**, **Spec-Order Compliance & No Faked Prerequisites**, **User-Facing Copy Hygiene**, and automated **DOM anti-mojibake assertions** (`/(Ã[£§©­³¡¢ªº]|â€|\uFFFD)/`). Mandatory on UI/E2E stories and on `--epic-close` / `--mvp-close`.

## 3. Severity Remediation & Auto-Logged Tech Debt

- **`CRITICAL` / `HIGH`:** Hard block (`changes_requested` + fix + regression test; residual-risk waivers belong exclusively to the Product Owner / Operator).
- **`MEDIUM`:** Fix before closing the story by default; deferral into `.harness/TECH-DEBT.md` requires architectural justification or explicit operator approval.
- **`LOW`:** Must be **automatically appended** to `.harness/TECH-DEBT.md` before closing (`blocked` if omitted). When open `LOW` items reach `low_debt_cap` (default `10`), `verify-delivery-gate.mjs` blocks new stories until `chore/tech-debt-sweep` runs.

## 4. Local Runtime, Vertical Slices & Operator Inspection Handoff

- Record honest `local_runtime_mode` (`full_local` | `partial_local` | `external_sandbox` | `not_feasible`) in `ARCHITECTURE.md` / `PROFILE.md`, and build a local Walking Skeleton before proposing any cloud deployment.
- Deliver user-facing stories as **Vertical Slices** (real UI + API + DB journey anchored in `PRODUCT-BRIEF.md`), applying WCAG 2.2 AA, semantic HTML/SEO, and desktop+mobile browser verification.
- Close visible stories and `--mvp-close` / `--epic-close` checkpoints with a ready-to-inspect **Operator Inspection Handoff** (Frontend URL + changes, Backend `/healthz` + ready `curl`, DB/container status, friction/limits, and real delivery layer: `domain_only` | `vertical_slice_local` | `homolog_integrated` | `production_ready` + open `TECH-DEBT.md` count).
