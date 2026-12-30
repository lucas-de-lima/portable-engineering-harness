# Configurable Git Versioning Modes & GMUD Triad Protocol

> Loaded on demand for Git branch promotion, homologation, and GMUD releases. Enforced mechanically by `.harness/upstream/scripts/verify-git-gate.mjs`.

## 1. Project-Configurable `versioning.mode` (`.harness/project-manifest.yaml`)

Choose and confirm the mode proportional to the project during Onboarding Pass 5:

| `versioning.mode` | Branch & Promotion Rules | Best Fit |
|---|---|---|
| **`feature_pr`** *(default)* | Direct commits to `main`/`master` blocked. Cut `feat/<slug>` (or `fix/*`, `hotfix/*`, `chore/*`) from `main`; merge cleanly into `main` via verified PR or authorized promotion receipt after `verify-delivery-gate.mjs` passes. | Agile teams, open-source, solo/product repos without separate homologation release trains. |
| **`homolog_stage`** | Direct commits to `main` blocked. Verified `feat/*` branches merge (`--no-ff`) into `homolog`. Validated releases promote `homolog` (or `release/*`) -> `main` via clean merge after GMUD Triad + operator-approved `.harness/gmuds/<id>.yaml`. | Products with a shared staging/homologation environment before production release. |
| **`enterprise_gmud_cherrypick`** | Strict release train: `feat/us-XX-<slug>` cut directly from `main` -> merged to `homolog` -> cherry-picked (`git cherry-pick -x <sha>`) onto `gmud/<id>-<slug>` cut from `main` ONLY with operator-approved `.harness/gmuds/<id>.yaml`. | Regulated enterprise environments promoting independent story subsets out of order. |
| **`single_branch_snapshot`** | Opt-in single-branch commits/snapshots on `main`. | Non-code creative, editorial, or operational notes workspaces when explicitly chosen by the operator. |

- Changing `versioning.mode` mid-delivery requires explicit operator authorization (`operator_approved_manifest_change: true` in the delivery log; otherwise `verify-delivery-gate.mjs` fails closed with `GATE_TAMPERING_DETECTED`).

## 2. GMUD Triad (*Grill Me with Docs*) Before `main` Release Promotion

Before promoting `homolog` / `release/*` -> `main` (in `homolog_stage` or `enterprise_gmud_cherrypick`) or closing a major release milestone:

1. **`backlog-specialist`:** Verifies every `BACKLOG.md` acceptance criterion against the physical codebase.
2. **`development-specialist`:** Presents verifiable artifacts (routes, migrations, runner logs, desktop+mobile screenshots).
3. **`challenger-specialist` + `qa-specialist` (`fresh_adversarial`):** Audit the complete **Mandatory Audit Bundle** (`PRODUCT-BRIEF.md`, `BACKLOG.md`, `.harness/TECH-DEBT.md`, `.harness/SECURITY-BASELINE.md`, runner logs, screenshots, live diff) and emit `approved` or `blocked`.
4. **`release-readiness-specialist`:** Prepares `.harness/gmuds/<gmud-id>.yaml` (`operator_approved: false`) and homologation package, then pauses for explicit operator approval. **Never deploy to production.**
