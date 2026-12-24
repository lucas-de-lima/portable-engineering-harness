# Changelog — Portable Engineering Harness

All notable changes to this project will be documented in this file.
The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and [Semantic Versioning](https://semver.org/).

## [0.3.0] — 2026-12-23

### Added
- **5th Pillar — Produto (`product-specialist`):** Added `product-specialist` to `config/roles-catalog.v1.json` covering the full product lifecycle (begin → middle → end) with on-demand skills from `anthropics/knowledge-work-plugins` (Product Management) alongside `grill-me` (`mattpocock/skills`).
- **Pass 0 — Product Discovery (`docs/bootstrap/AI_FIRST_BOOTSTRAP.md`):** Added greenfield/empty-directory entry point inside AI-First Onboarding with:
  - natural existing-docs check before Pass 0;
  - mandatory real subagent delegation to `product-specialist`;
  - 3 input tiers (*mini-briefing*, *medium briefing*, *raw dump*);
  - end-of-pillar `challenger-specialist` review (anti-goals, MVP vs. future);
  - `PRODUCT-BRIEF.md` as exit criterion.
- **Versioning hygiene:** Added `CHANGELOG.md` and synchronized `VERSION`, `harness-build.yaml`, and Blueprint `BLUEPRINT_STATUS.yaml` to `0.3.0`.

### Changed
- **Renamed `master` → `orchestrator`:** Updated `config/roles-catalog.v1.json` and `docs/bootstrap/AI_FIRST_BOOTSTRAP.md` to match the Blueprint rename (`Master` → `Orchestrator`).
- **Renumbered AI-First Onboarding:** Shifted previous onboarding steps after introducing Pass 0 Product Discovery.
- **Abstracted target authority:** Target-project escalation refers to the product owner / operator rather than a hardcoded personal name.

## [0.2.0] — 2026-11-21

### Added
- Completed H1–H8 build milestones, specialist pillars, provider integration contracts, security/portability policies, and `ready_for_target_use` decision.
- Subsequent pilot refinements (2026-12-17 / 2026-12-18): live OmniRoute & Phoenix `otlp-http-proto` verification, reusable `target-runner.mjs`, two-phase installation vs. onboarding boundary, root `AGENTS.md` + Daily Delivery Protocol, and mandatory curated `SKILL.md` loading.

## [0.1.0-dev] — 2026-11-19

### Added
- Initial `harness_source` repository bootstrap (`H0-01` through `H0-07`).
